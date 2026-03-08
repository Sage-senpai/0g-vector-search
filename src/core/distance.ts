import { Vector, DistanceMetric } from "../types";

/**
 * Compute cosine distance between two vectors.
 * Returns 1 - cosine_similarity (range: 0 = identical, 2 = opposite).
 */
export function cosineDistance(a: Vector, b: Vector): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 1;

  return 1 - dotProduct / denominator;
}

/**
 * Compute Euclidean (L2) distance between two vectors.
 */
export function euclideanDistance(a: Vector, b: Vector): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Compute negative dot product distance (lower = more similar).
 */
export function dotProductDistance(a: Vector, b: Vector): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return -dot;
}

/**
 * Returns the appropriate distance function for the given metric.
 */
export function getDistanceFunction(
  metric: DistanceMetric
): (a: Vector, b: Vector) => number {
  switch (metric) {
    case DistanceMetric.Cosine:
      return cosineDistance;
    case DistanceMetric.Euclidean:
      return euclideanDistance;
    case DistanceMetric.DotProduct:
      return dotProductDistance;
  }
}

/**
 * Normalize a vector to unit length (for cosine similarity preprocessing).
 */
export function normalizeVector(v: Vector): Vector {
  let norm = 0;
  for (let i = 0; i < v.length; i++) {
    norm += v[i] * v[i];
  }
  norm = Math.sqrt(norm);

  if (norm === 0) return v;

  const result = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) {
    result[i] = v[i] / norm;
  }
  return result;
}
