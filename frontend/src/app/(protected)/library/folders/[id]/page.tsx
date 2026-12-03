import { LibraryView } from "@/features/folders/components/LibraryView";

interface LibraryFolderPageProps {
  params: Promise<{ id: string }>;
}

export default async function LibraryFolderPage({ params }: LibraryFolderPageProps) {
  const { id } = await params;
  return <LibraryView folderId={id} />;
}
