import Image from "next/image";
import {
  Backpack,
  BookOpen,
  Camera,
  Glasses,
  Headphones,
  IdCard,
  KeyRound,
  Package,
  Shirt,
  Smartphone,
  Umbrella,
  Wallet,
  Watch,
  BottleWine,
  Headset,
  type LucideIcon,
} from "lucide-react";
import type { Category, Listing } from "./model";

const categories: Record<Category, LucideIcon> = {
  Electronics: Headphones,
  Cards: IdCard,
  Keys: KeyRound,
  Bags: Backpack,
  Bottles: BottleWine,
  Clothing: Shirt,
  Other: Package,
};
const examples: Record<string, LucideIcon> = {
  Sunglasses: Glasses,
  Watch,
  Wallet,
  Phone: Smartphone,
  Notebook: BookOpen,
  Umbrella,
  Camera,
  Earbuds: Headset,
};
export function Artwork({ item }: { item: Listing }) {
  if (item.photo)
    return (
      <Image
        src={item.photo}
        fill
        unoptimized
        draggable={false}
        alt={item.title}
      />
    );
  const Icon =
    (item.id.startsWith("demo-") ? examples[item.title] : undefined) ??
    categories[item.category] ??
    Package;
  return (
    <div className={"art " + item.category}>
      <Icon strokeWidth={1.65} aria-hidden="true" />
      <span>{item.title}</span>
    </div>
  );
}
