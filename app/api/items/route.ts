import { categories, type Category } from "../../model";
import {
  checkFile,
  client,
  field,
  json,
  localDemo,
  photo,
  Problem,
  readForm,
  route,
  upload,
  uuid,
} from "../server";

// A phone number entered in place of collection instructions stays off the public board.
function publicNote(note: string) {
  const compact = note.replace(/[\s().-]/g, "");
  return /^(?:0|\+?60)1\d{8,9}$/.test(compact) ? "" : note;
}

export const GET = route(async () => {
  if (localDemo()) return json({ demo: true, items: [] });
  const db = client();
  const { data, error } = await db
    .from("b2y_items")
    .select(
      "id,title,location,note,category,created_at,status,photo_path,video_path,masked_name,masked_number,retrieved_at",
    )
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw error;
  // Keep the response allowlist explicit even if the query changes later.
  const items = data.map((row) => ({
    id: row.id,
    title: row.title,
    location: row.location,
    note: publicNote(row.note),
    category: row.category,
    created_at: row.created_at,
    status: row.status,
    masked_name: row.masked_name,
    masked_number: row.masked_number,
    retrieved_at: row.retrieved_at,
    photo: row.photo_path
      ? db.storage.from("b2y-photos").getPublicUrl(row.photo_path).data
          .publicUrl
      : null,
    video: row.video_path ? "/api/video?id=" + row.id : null,
  }));
  return json({ demo: false, items });
});

export const POST = route(async (request) => {
  const form = await readForm(request);
  const title = field(form, "title", 100);
  const location = field(form, "location", 160);
  const note = field(form, "note", 1000, false);
  const category = field(form, "category", 24) as Category;
  if (!categories.includes(category))
    throw new Problem("Choose an item category.");
  const image = await photo(form, "photo");
  const db = client();
  const video_path = field(form, "video", 36, false) || null;
  if (video_path) {
    const file = await db.storage.from("b2y-video").download(uuid(video_path));
    if (file.error) throw new Problem("Upload the video again.");
    await checkFile(file.data, true);
  }
  const photo_path = await upload(image, "b2y-photos");
  const { data, error } = await db
    .from("b2y_items")
    .insert({ title, location, note, category, photo_path, video_path })
    .select("id")
    .single();
  if (error) throw error;
  return json({ id: data.id }, 201);
});
