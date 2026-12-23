import type { Review } from './founders'
export const reviews = new Map<string, Review>()
export const skipOutreach = new Set<string>()
export const established = new Map<string,string>()
export const scoringReviews = new Map(reviews)
export const priorFounders = new Map<string,[string,string,string,string]>()
