export const DAY = 86400000;
export const MAX_IMAGE = 4_000_000;
export const MAX_VIDEO = 20_000_000;
export const images = ["image/jpeg", "image/png", "image/webp"];
export const videos = ["video/mp4", "video/webm", "video/quicktime"];
export const categories = [
  "Electronics",
  "Cards",
  "Keys",
  "Bags",
  "Bottles",
  "Clothing",
  "Other",
] as const;
export type Category = (typeof categories)[number];
export type Status = "Available" | "Retrieved" | "Disputed";
export type Listing = {
  id: string;
  title: string;
  location: string;
  note: string;
  category: Category;
  created_at: string;
  status: Status;
  photo: string | null;
  video: string | null;
  masked_name: string | null;
  masked_number: string | null;
  retrieved_at: string | null;
};

export const umEmail = (email: string) =>
  email.length <= 100 &&
  /^[a-z0-9][a-z0-9._+-]{0,63}@(siswa\.)?um\.edu\.my$/i.test(email);

export function mask(name: string, number: string) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((part) => Array.from(part)[0].toUpperCase());
  return {
    masked_name: initials.map((letter) => letter + "•••").join(" "),
    masked_number:
      (number.length >= 8 ? number.slice(0, 2) : "") +
      "••••" +
      number.slice(-2),
  };
}
