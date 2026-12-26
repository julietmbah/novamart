import { connection } from "next/server";
import { createAnonymousClient as createClient } from "@/lib/supabase/server";
import { parseManagedImagePath,productImageBucket,maxImageBytes,matchesImageSignature } from "@/lib/catalogue/image-source";

const privateHeaders={"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie","X-Content-Type-Options":"nosniff"};
const notFound=()=>new Response(null,{status:404,headers:privateHeaders});
export async function GET(_request:Request,{params}:{params:Promise<{productId:string;fileName:string}>}) {
  await connection();
  const {productId,fileName}=await params;
  const image=parseManagedImagePath(productId+"/"+fileName);
  if (!image) return notFound();
  try {
    // Only the anonymous role can download only RLS-visible
    // objects. Do not use a privileged client or a publicly cacheable signed URL.
    const db=await createClient();
    const {data,error}=await db.storage.from(productImageBucket).download(image.path);
    if (error||!data||data.size>maxImageBytes) return notFound();
    const buffer=await data.arrayBuffer();
    if (!matchesImageSignature(new Uint8Array(buffer),image.mime)) return notFound();
    return new Response(buffer,{headers:{...privateHeaders,"Content-Type":image.mime,
      "Content-Disposition":"inline","Content-Security-Policy":"default-src 'none'; sandbox"}});
  } catch { return notFound(); }
}
