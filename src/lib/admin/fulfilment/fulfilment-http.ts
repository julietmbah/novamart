import "server-only";
import { NextResponse } from "next/server";
export const fulfilmentReply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie"}});
export const validFulfilmentOrigin=(request:Request)=>request.headers.get("origin")===new URL(request.url).origin&&request.headers.get("sec-fetch-site")!=="cross-site";
export async function readFulfilmentBody(request:Request):Promise<unknown>{
  const limit=4096,length=request.headers.get("content-length");
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json"||
    length!==null&&(!/^\d+$/.test(length)||Number(length)>limit)||!request.body)throw Error("Invalid request");
  const reader=request.body.getReader(),decoder=new TextDecoder();let bytes=0,body="";
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw Error("Request too large");}
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode()) as unknown;
  }finally{reader.releaseLock();}
}
