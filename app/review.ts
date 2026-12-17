export type Pending = {
  id: string;
  title: string;
  location: string;
  disputed_at: string;
};
export type Evidence = Pending & {
  note: string;
  expires_at: string;
  retrieved_at: string;
  retriever_name: string;
  retriever_number: string;
  retriever_email: string;
  proof_description: string;
  proof: string | null;
  reporter_email: string;
  dispute_reason: string;
  dispute: string | null;
};
export type Queue = {
  pending: Pending[];
  history: {
    id: string;
    title: string;
    reviewer: string;
    outcome: string;
    note: string;
    decided_at: string;
  }[];
  restrictions: {
    id: string;
    email: string;
    reason: string;
    expires_at: string;
  }[];
};
export type Message = {
  thread_id: string;
  item_id: string;
  title: string;
  mine: boolean;
  body: string;
  sent_at: string;
  as_retriever: boolean;
};
export function when(date: string) {
  return (
    new Date(date).toLocaleString("en-MY", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kuala_Lumpur",
    }) + " MYT"
  );
}
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Try again later.";
