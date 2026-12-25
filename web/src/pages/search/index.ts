import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Search",
  description: "Search public people, posts and tags",
};

export { SearchPage as default } from "./ui/SearchPage";
