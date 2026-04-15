/**
 * GLYPH digest format types.
 *
 * These define the structured output of any compression engine.
 * The eval harness validates compressed inputs against this schema.
 */

export interface DigestClaim {
  claim: string;
  confidence: number;
  source_span?: [number, number];
  type:
    | "quantitative_fact"
    | "qualitative_assessment"
    | "forward_guidance"
    | "causal_relationship"
    | "entity_relationship"
    | "temporal_event";
}

export interface DigestEntity {
  name: string;
  type: "company" | "person" | "product" | "segment" | "metric" | "other";
  mentions: number;
}

export interface DigestRelationship {
  subject: string;
  predicate: string;
  object: string;
  confidence: number;
}

export interface CompressionMetadata {
  original_tokens: number;
  digest_tokens: number;
  ratio: number;
  fidelity_score?: number;
}

export interface GlyphDigest {
  glyph_version: string;
  digest_id: string;
  domain: string;
  entity?: string;
  timestamp: string;
  compression: CompressionMetadata;
  summary: string;
  structured_claims: DigestClaim[];
  entities: DigestEntity[];
  relationships: DigestRelationship[];
  reasoning_anchors: string[];
  source_hash: string;
  eval_attestation?: string;
}
