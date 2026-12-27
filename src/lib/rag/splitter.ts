import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { toPublicListing, type KnowledgeDoc, type Listing } from "@/lib/types";
import { formatInr } from "@/lib/listings";

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 750,
  chunkOverlap: 120,
  separators: ["\n\n", "\n", ". ", " ", ""],
});

export async function splitKnowledgeDocToLangChainDocs(
  doc: Pick<KnowledgeDoc, "id" | "brokerId" | "title" | "category" | "projectName" | "content">
): Promise<Document[]> {
  const header = [
    `Title: ${doc.title}`,
    doc.projectName ? `Project: ${doc.projectName}` : "",
    `Category: ${doc.category.replace(/_/g, " ")}`,
  ]
    .filter(Boolean)
    .join(" | ");

  const rawDocs = await splitter.createDocuments(
    [doc.content],
    [
      {
        docId: doc.id,
        brokerId: doc.brokerId,
        sourceTitle: doc.title,
        sourceType: doc.category === "client_custom" ? "client_note" : "knowledge_doc",
        projectName: doc.projectName,
      },
    ]
  );

  return rawDocs.map((d, idx) =>
    new Document({
      pageContent: `${header}\n${d.pageContent}`,
      metadata: {
        ...d.metadata,
        chunkIndex: idx,
      },
    })
  );
}

export async function listingToLangChainDocs(listing: Listing): Promise<Document[]> {
  // Never index private ownerName or ownerPhone
  const pub = toPublicListing(listing);
  const priceLabel = `${formatInr(pub.priceInr)}${pub.type === "rent" ? "/month" : ""}`;
  const text = [
    `Property Listing: ${pub.title}`,
    `Type: ${pub.type === "buy" ? "For Sale" : "For Rent"} | Configuration: ${pub.bhk} BHK | Price: ${priceLabel}`,
    `Location: ${pub.area}${pub.city ? `, ${pub.city}` : ""}${pub.locationIsPublic && pub.publicLocation ? ` (${pub.publicLocation})` : ""}`,
    `Furnishing: ${pub.furnishing} | Availability: ${pub.availability}`,
    pub.description ? `Details: ${pub.description}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const docs = await splitter.createDocuments(
    [text],
    [
      {
        docId: listing.id,
        brokerId: listing.brokerId,
        sourceTitle: listing.title,
        sourceType: "listing",
      },
    ]
  );

  return docs.map((d, idx) =>
    new Document({
      pageContent: d.pageContent,
      metadata: {
        ...d.metadata,
        chunkIndex: idx,
      },
    })
  );
}
