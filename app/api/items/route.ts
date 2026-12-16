import { db, cutoff, failure, field, valid } from "../db";

export async function GET() {
  const { data, error } = await db()
    .from("lost_items")
    .select(
      "id,title,location_tag,item_photo_url,env_video_url,note,status,created_at",
    )
    .gte("created_at", cutoff())
    .order("created_at", { ascending: false });
  return error
    ? failure()
    : Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const invalid = () =>
    new Response("Check title, location and media format.", { status: 400 });
  if (!form) return invalid();
  const title = field(form, "title"),
    location_tag = field(form, "location"),
    note = field(form, "note");
  if (
    !title ||
    !location_tag ||
    title.length > 160 ||
    location_tag.length > 160 ||
    note.length > 2000
  )
    return invalid();
  const photo = form.get("photo"),
    video = form.get("video");
  if (typeof photo === "string" || typeof video === "string") return invalid();
  if ((photo?.size || 0) + (video?.size || 0) > 4000000)
    return new Response("Media too large.", { status: 413 });
  if (
    (photo && !(await valid(photo))) ||
    (video && !(await valid(video, true)))
  )
    return invalid();
  const client = db();
  const bucket = client.storage.from("media");
  const media_paths: string[] = [];
  async function upload(file: File) {
    const path = "reports/" + crypto.randomUUID();
    const { error } = await bucket.upload(path, file, {
      contentType: file.type,
    });
    if (error) throw error;
    media_paths.push(path);
    return bucket.getPublicUrl(path).data.publicUrl;
  }
  try {
    const item_photo_url = photo
      ? await upload(photo)
      : "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=500";
    const env_video_url = video
      ? await upload(video)
      : "https://www.w3schools.com/html/mov_bbb.mp4";
    const { error } = await client
      .from("lost_items")
      .insert({
        title,
        location_tag,
        note,
        item_photo_url,
        env_video_url,
        media_paths,
        status: "Active",
        claims: [],
        created_at: Date.now(),
      });
    if (error) throw error;
    return new Response(null, { status: 201 });
  } catch {
    if (media_paths.length) await bucket.remove(media_paths);
    return failure();
  }
}
