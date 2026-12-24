"""Build a local-only YC research database from private Bookface MCP CSV responses."""
import csv
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
from urllib.parse import urlparse

os.umask(0o077)
root = Path(sys.argv[1]).resolve()
if Path(__file__).resolve().parents[1] in [root, *root.parents]:
    sys.exit("Use a private directory outside the checkout")
os.chdir(root)


def read(path):
    return json.loads(Path(path).read_text())


def result(path):
    return read(path)['structuredContent']['result']


def rows(path):
    payload = result(path)
    data = list(csv.DictReader(io.StringIO(payload['csv_results'])))
    assert len(data) == payload['count'], path
    return data


def clean(s):
    return s.removeprefix("'").strip()


def host(s):
    return urlparse(clean(s)).hostname.removeprefix('www.') if urlparse(clean(s)).hostname else ''


def batch(s):
    return {'Winter': 'W', 'Spring': 'P', 'Summer': 'S', 'Fall': 'F'}.get(s.split()[0], '') + s[-2:] if ' ' in s else s


def unpack(value):
    return next(csv.reader([value], skipinitialspace=True))


for plan, labels, key in [('plan','batches','batches'), ('bplan','cbatches','batch')]:
    seen = {}
    for tool,args,path in read(plan+'.json'):
        if 'filters' in args:
            label = args['filters'][key]
            seen.setdefault(label,set()).update(r['id'] for r in rows(path))
    expected = result(labels+'.json')['counts']
    assert {k:len(v) for k,v in seen.items()} == {k:v for k,v in expected.items() if k!='Unspecified'}

companies = {str(c['id']): c for c in read('all.json')}
assert len(companies) == read('meta.json')['companies']['all']['count']
books, people, jobs, edges = {}, {}, {}, {}
targets = {k for k,c in companies.items() if c['top_company'] or c['name'] in ['Slash','Exa']}
for plan in ['plan','bplan','employers','extra','missing']:
    for tool, args, file in read(plan+'.json'):
        if 'group_counts_by' in args or file == 'ends.json':
            continue
        for row in rows(file):
            key = row['id']
            if tool == 'search.companies':
                if key not in books or 'position_end' in args['fields']:
                    books[key] = row
            elif 'past_experiences' in row:
                for item in json.loads(clean(row['past_experiences']).split(' (showing ')[0] or '[]'):
                    link = item.get('link','')
                    m = re.search(r'/company/(\d+)',link)
                    for cid in targets:
                        if (m and m[1] == cid) or (not m and link.casefold() == companies[cid]['name'].casefold()):
                            jobs[key,cid] = 'company ID' if m else jobs.get((key,cid),'name only')
            else:
                people[key] = row
    if plan=='plan':
        assert set(books)==set(companies)

for cid,c in books.items():
    for kind in ['active','inactive']:
        ids = unpack(c.get(kind+'_founders.user_id',''))
        ends = unpack(c.get('inactive_founders.position_end',''))
        for i,uid in enumerate(ids):
            if uid.isdigit():
                edges[uid,cid] = (kind, ends[i] if kind=='inactive' and len(ends)==len(ids) else '')

db = sqlite3.connect('coverage-'+str(os.getpid())+'.build')
db.execute('PRAGMA foreign_keys=ON')
db.executescript("""
CREATE TABLE companies(id INTEGER PRIMARY KEY,name,batch,status,website,bookface,public_url,industry,team_size,top_company,review);
CREATE TABLE founders(id INTEGER PRIMARY KEY,name,batches,current_company,bookface);
CREATE TABLE roles(person INTEGER REFERENCES founders,company INTEGER REFERENCES companies,role,end_date,PRIMARY KEY(person,company));
CREATE TABLE alumni(person INTEGER REFERENCES founders,employer INTEGER REFERENCES companies,match_type,PRIMARY KEY(person,employer));
""")
for k,r in books.items():
    c = companies.get(k)
    flags = []
    if c:
        for field,expected,actual in [('name',c['name'],clean(r['name'])),('batch',batch(c['batch']),r['batch']),('status',c['status'],r['status']),('domain',host(c['website'] or ''),host(r['website']))]:
            if expected != actual:
                flags.append(field)
    else:
        flags.append('outside public snapshot')
    c = c or {}
    db.execute('INSERT INTO companies VALUES (?,?,?,?,?,?,?,?,?,?,?)',(k,clean(r['name']),r['batch'],r['status'],clean(r['website']),'https://bookface.ycombinator.com/company/'+k,c.get('url'),c.get('industry'),c.get('team_size'),c.get('top_company'),','.join(flags)))
for k in set(people) | {x[0] for x in edges} | {x[0] for x in jobs}:
    r = people.get(k,{})
    db.execute('INSERT INTO founders VALUES (?,?,?,?,?)',(k,' '.join(clean(r.get(f,'')) for f in ['first_name','last_name']).strip(),r.get('batches',''),clean(r.get('company','')),'https://bookface.ycombinator.com/user/'+k))
db.executemany('INSERT INTO roles VALUES (?,?,?,?)',[(u,c,*v) for (u,c),v in edges.items()])
db.executemany('INSERT INTO alumni VALUES (?,?,?)',[(u,c,v) for (u,c),v in jobs.items()])
db.executescript("""
CREATE VIEW histories AS SELECT person,name AS founder,bookface AS profile,batches,current_company,
 (SELECT group_concat(c.name || ' (' || c.batch || ')',' → ') FROM
 (SELECT name,batch FROM roles JOIN companies ON companies.id=roles.company WHERE roles.person=f.id
 ORDER BY substr(batch,-2),instr('WPSF',substr(batch,1,1))) c) AS history,
 count(distinct company) AS companies,count(distinct batch) AS batches_linked
 FROM founders f JOIN roles ON f.id=roles.person JOIN (SELECT id AS cid,batch FROM companies) ON cid=company GROUP BY person;
CREATE VIEW repeats AS SELECT * FROM histories WHERE person IN
 (SELECT person FROM roles JOIN companies ON company=id WHERE batch GLOB '[WPSF][0-9][0-9]'
 GROUP BY person HAVING count(distinct batch)>1);
CREATE VIEW returns AS SELECT DISTINCT r.person,p.founder,c.batch,p.history,p.profile FROM repeats p
 JOIN roles r ON p.person=r.person JOIN companies c ON r.company=c.id
 JOIN roles prev ON prev.person=r.person JOIN companies old ON old.id=prev.company
 WHERE old.batch GLOB '[WPSF][0-9][0-9]' AND c.batch GLOB '[WPSF][0-9][0-9]'
 AND (substr(old.batch,-2),instr('WPSF',substr(old.batch,1,1))) <
 (substr(c.batch,-2),instr('WPSF',substr(c.batch,1,1)));
CREATE VIEW review AS SELECT id,name,batches,current_company,bookface FROM founders
 WHERE batches LIKE '%,%' AND id NOT IN (SELECT person FROM repeats);
CREATE VIEW transitions AS SELECT f.name,c.name AS company,c.batch,c.status,r.end_date,f.current_company,f.bookface,c.public_url
 FROM roles r JOIN founders f ON f.id=r.person JOIN companies c ON c.id=r.company
 WHERE r.role='inactive' AND (c.top_company OR c.status IN ('Acquired','Public') OR r.end_date>='2025-01-01')
 AND NOT EXISTS (SELECT 1 FROM roles x WHERE x.person=r.person AND x.role='active')
 ORDER BY r.end_date DESC;
CREATE VIEW sources AS SELECT c.name,c.batch,c.public_url,count(a.person) AS overlap,
 count(CASE WHEN a.match_type='company ID' THEN 1 END) AS matched_id,
 count(CASE WHEN a.match_type='company ID' AND EXISTS(SELECT 1 FROM roles r WHERE r.person=a.person AND r.company!=a.employer)
 AND NOT EXISTS(SELECT 1 FROM roles r WHERE r.person=a.person AND r.company=a.employer) THEN 1 END) AS other_company_founders
 FROM companies c LEFT JOIN alumni a ON a.employer=c.id WHERE c.top_company OR c.name IN ('Exa','Slash')
 GROUP BY c.id ORDER BY overlap DESC;
CREATE VIEW batches AS SELECT c.batch,count(distinct c.id) AS companies,count(distinct c.public_url) AS public,
 count(distinct r.person) AS founders,count(distinct p.person) AS repeats_present,count(distinct q.person) AS returning_founders
 FROM companies c LEFT JOIN roles r ON r.company=c.id LEFT JOIN repeats p ON p.person=r.person LEFT JOIN returns q ON q.person=r.person AND q.batch=c.batch GROUP BY c.batch;
""")
db.execute("CREATE INDEX person_company ON roles(company,person)")

db.executescript('''
CREATE VIEW network AS SELECT c.name AS employer,a.match_type,f.name AS founder,h.history,f.current_company,f.bookface,
 CASE WHEN EXISTS(SELECT 1 FROM roles r WHERE r.person=f.id AND r.company=c.id) THEN 'own company'
 WHEN h.history IS NULL THEN 'unresolved' ELSE 'verify employment dates' END AS review
 FROM alumni a JOIN founders f ON f.id=a.person JOIN companies c ON c.id=a.employer LEFT JOIN histories h ON h.person=f.id
 ORDER BY c.name,f.name;
CREATE VIEW exit_review AS SELECT * FROM transitions WHERE status IN ('Acquired','Public') AND end_date>='2026-01-01';
''')
for table in ['network','exit_review','companies','founders','roles','alumni','repeats','returns','review','transitions','sources','batches']:
    cur = db.execute('SELECT * FROM '+table)
    with open(table+'.csv','w',newline='') as out:
        w=csv.writer(out)
        w.writerow([x[0] for x in cur.description])
        w.writerows([("'"+s if isinstance(s,str) and s.startswith(('=','+','-','@')) else s) for s in row] for row in cur)
    print(table,db.execute('SELECT count(*) FROM '+table).fetchone()[0])
assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
assert not db.execute('PRAGMA foreign_key_check').fetchall()
db.commit()
db.close()
os.replace('coverage-'+str(os.getpid())+'.build','coverage.sqlite')
