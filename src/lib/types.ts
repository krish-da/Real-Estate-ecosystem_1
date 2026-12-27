export type ListingType = "buy" | "rent";
export type Availability = "available" | "on_hold" | "sold" | "rented";

export interface Broker {
  id: string;
  businessName: string;
  ownerName: string;
  email: string;
  city: string;
  phone?: string;
}

export interface Listing {
  id: string;
  brokerId: string;
  title: string;
  type: ListingType;
  area: string;
  city: string;
  bhk: number;
  priceInr: number;
  furnishing: "unfurnished" | "semi" | "fully";
  availability: Availability;
  description: string;
  photoUrl: string;
  publicLocation?: string;
  locationIsPublic?: boolean;
  /** PRIVATE: broker-only, never client-facing */
  ownerName: string;
  /** PRIVATE: broker-only, never client-facing */
  ownerPhone: string;
  createdAt: string;
  updatedAt: string;
}

export type ListingInput = Omit<Listing, "id" | "brokerId" | "createdAt" | "updatedAt">;
export type PublicListing = Omit<Listing, "ownerName" | "ownerPhone" | "brokerId">;

export function toPublicListing(l: Listing): PublicListing {
  const { ownerName: _o, ownerPhone: _p, brokerId: _b, ...pub } = l;
  return pub;
}

export type KnowledgeCategory =
  | "project_brochure"
  | "pricing_sheet"
  | "rera_legal"
  | "locality_guide"
  | "client_custom"
  | "faq";

export const KNOWLEDGE_CATEGORIES: { id: KnowledgeCategory; label: string }[] = [
  { id: "project_brochure", label: "Project Brochure & Specs" },
  { id: "pricing_sheet", label: "Pricing & Payment Plan" },
  { id: "rera_legal", label: "RERA & Legal Compliance" },
  { id: "locality_guide", label: "Locality & Connectivity" },
  { id: "client_custom", label: "Custom Client Data & Notes" },
  { id: "faq", label: "Frequently Asked Questions" },
];

export interface KnowledgeDoc {
  id: string;
  brokerId: string;
  title: string;
  category: KnowledgeCategory;
  projectName: string;
  content: string;
  chunkCount: number;
  embeddingModel: string;
  indexed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type KnowledgeDocInput = Omit<
  KnowledgeDoc,
  "id" | "brokerId" | "chunkCount" | "embeddingModel" | "indexed" | "createdAt" | "updatedAt"
>;

export interface KnowledgeChunk {
  id: string;
  brokerId: string;
  docId: string;
  sourceTitle: string;
  sourceType: "knowledge_doc" | "listing" | "client_note";
  chunkIndex: number;
  text: string;
  embedding: number[];
  createdAt: string;
}

export interface RagCitation {
  docId: string;
  sourceTitle: string;
  sourceType: "knowledge_doc" | "listing" | "client_note";
  score: number;
  excerpt: string;
}

export interface RagAnswer {
  answer: string;
  grounded: boolean;
  citations: RagCitation[];
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
}
