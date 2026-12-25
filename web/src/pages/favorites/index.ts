import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Saved posts",
  description: "Your saved posts",
};

export { FavoritesPage as default } from "./ui/FavoritesPage";
