"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect,useRef,useState,type DragEvent } from "react";
import { ArrowLeft, ArrowDown, ArrowUp, CheckCircle2, CircleAlert, ImagePlus, RefreshCw, Save, Star, Trash2, CloudUpload, X } from "lucide-react";
import CatalogueImage from "@/components/catalogue/catalogue-image";
import { imageFileError,maxProductImages } from "@/lib/catalogue/image-source";
import { parseProductImageGallery,validAlt,type ProductImageGallery,type ProductPhoto,type ImageAction } from "@/lib/admin/products/product-images";

type Selection={file:File;preview:string;key:string;alt:string};
const statusLabels={draft:"Draft",active:"Active",archived:"Archived"};
const accept="image/jpeg,image/png,image/webp";

function PhotoCard({photo,index,total,busy,onCommand,onReplace,onRemove,canUp,canDown}:{
  photo:ProductPhoto;index:number;total:number;busy:boolean;canUp:boolean;canDown:boolean;
  onCommand:(photo:ProductPhoto,action:ImageAction,alt?:string)=>void;onReplace:(photo:ProductPhoto)=>void;onRemove:(photo:ProductPhoto)=>void;
}) {
  const [alt,setAlt]=useState(photo.alt);
  return <article className="nmad-media-card">
    <div className="nmad-media-photo"><CatalogueImage staffPreview src={photo.url} alt={photo.alt} sizes="(max-width: 700px) 80vw, 260px"/>
      {photo.primary&&<span className="nmad-media-primary"><Star size={13} aria-hidden="true"/> Primary image</span>}
    </div>
    <div className="nmad-media-card-body">
      <div className="nmad-media-card-title"><strong>Image {index+1} of {total}</strong>
        {!photo.primary&&<button type="button" className="nmad-product-view" disabled={busy} onClick={()=>onCommand(photo,"primary")}><Star size={14} aria-hidden="true"/> Make primary</button>}
      </div>
      <div className="nmad-create-field"><label htmlFor={"photo-alt-"+photo.id}>Image description</label>
        <div className="nmad-media-alt"><input id={"photo-alt-"+photo.id} value={alt} onChange={event=>setAlt(event.target.value)} maxLength={200} disabled={busy}/>
          <button className="nmad-product-secondary" type="button" disabled={busy||!validAlt(alt)||alt.trim()===photo.alt} aria-label={"Save description for image "+(index+1)} onClick={()=>onCommand(photo,"alt",alt)}><Save size={15} aria-hidden="true"/></button>
        </div>
      </div>
      <div className="nmad-media-card-actions">
        <button type="button" className="nmad-product-secondary" disabled={busy} onClick={()=>onReplace(photo)}><ImagePlus size={15} aria-hidden="true"/> Replace</button>
        <button type="button" className="nmad-product-secondary" disabled={busy||!canUp} aria-label={"Move image "+(index+1)+" earlier"} onClick={()=>onCommand(photo,"up")}><ArrowUp size={15} aria-hidden="true"/></button>
        <button type="button" className="nmad-product-secondary" disabled={busy||!canDown} aria-label={"Move image "+(index+1)+" later"} onClick={()=>onCommand(photo,"down")}><ArrowDown size={15} aria-hidden="true"/></button>
        <button type="button" className="nmad-product-secondary nmad-media-remove" disabled={busy} aria-label={"Remove image "+(index+1)} onClick={()=>onRemove(photo)}><Trash2 size={15} aria-hidden="true"/></button>
      </div>
    </div>
  </article>;
}

export default function AdminProductImages({initial}:{initial:ProductImageGallery}) {
  const [gallery,setGallery]=useState(initial);
  const [selected,setSelected]=useState<Selection[]>([]);
  const [replacePhoto,setReplacePhoto]=useState<ProductPhoto|null>(null);
  const [removePhoto,setRemovePhoto]=useState<ProductPhoto|null>(null);
  const [dragging,setDragging]=useState(false);
  const [busy,setBusy]=useState<string|null>(null);
  const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
  const [feedback,setFeedback]=useState<{kind:"success"|"error";message:string}|null>(null);
  const [needsRefresh,setNeedsRefresh]=useState(false);
  const inputRef=useRef<HTMLInputElement>(null);
  const selectionRef=useRef<Selection[]>([]);
  const running=useRef(false);
  const noticeRef=useRef<HTMLDivElement>(null);
  const uploadRef=useRef<HTMLDivElement>(null);
  const confirmRef=useRef<HTMLDivElement>(null);
  const disabled=Boolean(busy)||needsRefresh;
  const galleryImages=gallery.images;
  const remaining=Math.max(0,maxProductImages-galleryImages.length);

  useEffect(()=>()=>{for(const item of selectionRef.current) URL.revokeObjectURL(item.preview);},[]);
  useEffect(()=>{if(feedback?.kind==="error") noticeRef.current?.focus();},[feedback]);
  useEffect(()=>{if(removePhoto) confirmRef.current?.focus();},[removePhoto]);
  function clearSelected() {
    for(const item of selectionRef.current) URL.revokeObjectURL(item.preview);
    selectionRef.current=[];
    setSelected([]);
    if(inputRef.current) inputRef.current.value="";
  }
  function chooseFiles(files:FileList|File[]) {
    if(disabled) return;
    const allowed=replacePhoto?1:remaining;
    const incoming=Array.from(files);
    if(!incoming.length) return;
    if(incoming.length>allowed) {setFeedback({kind:"error",message:replacePhoto?"Choose one replacement image.":"Only "+allowed+" more images can be added."});return;}
    const invalid=incoming.find(file=>imageFileError(file));
    if(invalid) {setFeedback({kind:"error",message:invalid.name+": "+imageFileError(invalid)});return;}
    clearSelected();
    const items=incoming.map(file=>({file,preview:URL.createObjectURL(file),key:crypto.randomUUID(),alt:replacePhoto?.alt??gallery.name.slice(0,200)}));
    selectionRef.current=items;
    setSelected(items);
    setFeedback(null);
  }
  function removeSelection(key:string) {
    const removed=selectionRef.current.find(item=>item.key===key);
    if(removed) URL.revokeObjectURL(removed.preview);
    selectionRef.current=selectionRef.current.filter(item=>item.key!==key);
    setSelected(selectionRef.current);
    if(inputRef.current) inputRef.current.value="";
  }
  function changeAlt(key:string,value:string) {
    selectionRef.current=selectionRef.current.map(item=>item.key===key?{...item,alt:value}:item);
    setSelected(selectionRef.current);
  }
  function startReplace(photo:ProductPhoto) {
    if(disabled) return;
    clearSelected();
    setReplacePhoto(photo);
    setFeedback(null);
    uploadRef.current?.scrollIntoView({block:"start"});
    uploadRef.current?.focus();
  }
  function drop(event:DragEvent<HTMLDivElement>) {
    event.preventDefault();setDragging(false);chooseFiles(event.dataTransfer.files);
  }
  async function send(body:FormData|Record<string,unknown>) {
    const response=await fetch("/api/admin/products/"+gallery.id+"/images",{method:"POST",cache:"no-store",
      ...(body instanceof FormData?{body}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
    let data:{gallery?:unknown;message?:unknown};
    try {data=await response.json();} catch {setNeedsRefresh(true);throw new Error("We could not confirm the change. Refresh the gallery before retrying.");}
    if(!response.ok) {
      if(response.status===409||response.status===404||response.status>=500) setNeedsRefresh(true);
      throw new Error(typeof data.message==="string"?data.message:"Unable to update product images.");
    }
    try {
      const next=parseProductImageGallery(data.gallery,gallery.id);
      setGallery(next);
      return {gallery:next,message:typeof data.message==="string"?data.message:"Gallery updated."};
    } catch {setNeedsRefresh(true);throw new Error("We could not confirm the change. Refresh the gallery before retrying.");}
  }
  function report(error:unknown) {
    if(error instanceof TypeError) setNeedsRefresh(true);
    setFeedback({kind:"error",message:error instanceof TypeError?"Connection interrupted. Refresh the gallery before trying again.":error instanceof Error?error.message:"Unable to save the changes."});
  }
  async function upload() {
    if(running.current||disabled||!selected.length||selected.some(item=>!validAlt(item.alt))) return;
    running.current=true;
    setBusy("Uploading images");setFeedback(null);
    let version=gallery.version,done=0;
    const queue=[...selected],target=replacePhoto;
    setProgress({done:0,total:queue.length});
    try {
      for(const item of queue) {
        const form=new FormData();
        form.set("file",item.file);
        form.set("alt",item.alt.trim());
        form.set("version",version);
        form.set("replaceId",target?.id??"");
        const result=await send(form);
        version=result.gallery.version;
        done++;
        setProgress({done,total:queue.length});
        removeSelection(item.key);
      }
      setReplacePhoto(null);
      setFeedback({kind:"success",message:target?"Image replaced.":done===1?"Image uploaded.":done+" images uploaded."});
    } catch(error) {report(error);}
    finally {running.current=false;setBusy(null);setProgress(null);}
  }
  async function command(photo:ProductPhoto,action:ImageAction,alt?:string) {
    if(running.current||disabled) return;
    running.current=true;setBusy(action==="remove"?"Removing image":"Saving changes");setFeedback(null);
    try {
      const result=await send({action,imageId:photo.id,version:gallery.version,alt:alt??null});
      if(action==="remove"&&replacePhoto?.id===photo.id) {setReplacePhoto(null);clearSelected();}
      if(action==="remove") setRemovePhoto(null);
      setFeedback({kind:"success",message:result.message});
    } catch(error){setRemovePhoto(null);report(error);}
    finally{running.current=false;setBusy(null);}
  }
  async function cleanup() {
    if(running.current||disabled) return;
    running.current=true;setBusy("Cleaning up Storage");setFeedback(null);
    try {
      const result=await send({action:"cleanup"});
      setFeedback({kind:"success",message:result.gallery.cleanupCount?"Some private files still need cleanup. Try again later.":"Storage cleanup complete."});
    } catch(error) {report(error);}
    finally{running.current=false;setBusy(null);}
  }
  const secondary=galleryImages.filter(i=>!i.primary);
  return <>
    <div className="nmad-page-heading nmad-create-heading">
      <div><Link href="/admin/products" prefetch={false} className="nmad-create-back"><ArrowLeft size={16} aria-hidden="true"/> All products</Link>
        <h1>Product images</h1><p>{gallery.name}</p></div>
      <div className="nmad-edit-status"><span className={"nmad-product-state state-"+gallery.status}>{statusLabels[gallery.status]}</span>
        <Link href={"/admin/products/"+gallery.id+"/edit"} prefetch={false} className="nmad-product-secondary">Edit product</Link>
      </div>
    </div>
    <div className="nmad-media-workspace" aria-busy={Boolean(busy)}>
      {feedback&&<div className={"nmad-media-notice "+(feedback.kind==="error"?"nmad-create-error-summary":"nmad-media-success")} role={feedback.kind==="error"?"alert":"status"} tabIndex={-1} ref={noticeRef}>
        {feedback.kind==="error"?<CircleAlert size={20} aria-hidden="true"/>:<CheckCircle2 size={20} aria-hidden="true"/>}<p>{feedback.message}</p>
      </div>}
      {needsRefresh&&<div className="nmad-edit-warning">Refresh to get the latest gallery before making more changes. Selected files will be cleared.
        <button type="button" className="nmad-product-secondary" onClick={()=>window.location.reload()}><RefreshCw size={15} aria-hidden="true"/> Refresh gallery</button></div>}
      {gallery.cleanupCount>0&&<div className="nmad-edit-warning">Removed or expired uploads are no longer available to shoppers. {gallery.cleanupCount} private {gallery.cleanupCount===1?"file needs":"files need"} cleanup.
        <button type="button" disabled={disabled} className="nmad-product-secondary" onClick={cleanup}>Retry Storage cleanup</button></div>}
      <section className="nmad-panel nmad-media-panel" ref={uploadRef} tabIndex={-1} aria-labelledby="upload-heading">
        <div className="nmad-panel-header"><div><h2 id="upload-heading">{replacePhoto?"Replace image":"Upload product images"}</h2><p>{replacePhoto?"Your existing image stays in place until the new one is saved.":"JPG, PNG or WebP, up to 3 MB each."}</p></div>
          <span className="nmad-media-count">{galleryImages.length} / {maxProductImages} images</span>
        </div>
        {replacePhoto&&<div className="nmad-media-replace-banner"><span>Replacing {replacePhoto.primary?"the primary image":"a gallery image"}.</span>
          <button type="button" disabled={disabled} className="nmad-product-secondary" onClick={()=>{setReplacePhoto(null);clearSelected();}}>Cancel replacement</button>
        </div>}
        <div className={"nmad-media-drop"+(dragging?" is-dragging":"")} onDragOver={event=>{event.preventDefault();if(!disabled)setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={drop}>
          <CloudUpload size={34} aria-hidden="true"/>
          <strong>{replacePhoto?"Choose your replacement image":"Drag your images here"}</strong>
          <p>{replacePhoto?"Select one file.":remaining?("You can add "+remaining+" more "+(remaining===1?"image.":"images.")):"Your gallery is full. Replace or remove an existing image."}</p>
          <input ref={inputRef} type="file" accept={accept} multiple={!replacePhoto} className="nm-sr-only" tabIndex={-1}
            aria-label="Product image files" disabled={disabled||(!replacePhoto&&!remaining)} onChange={event=>{if(event.target.files)chooseFiles(event.target.files);}}/>
          <button type="button" className="nmad-product-secondary" disabled={disabled||(!replacePhoto&&!remaining)} onClick={()=>inputRef.current?.click()}><ImagePlus size={17} aria-hidden="true"/> Choose {replacePhoto?"image":"images"}</button>
        </div>
        {selected.length>0&&<div className="nmad-media-selection">
          {selected.map(item=><div className="nmad-media-pending" key={item.key}>
            <div className="nmad-media-pending-photo"><Image src={item.preview} alt="" fill unoptimized sizes="64px"/></div>
            <div className="nmad-create-field"><span className="nmad-media-file-name">{item.file.name} <small>{(item.file.size/1024).toFixed(0)} KB</small></span>
              <label htmlFor={"upload-alt-"+item.key}>Image description</label><input id={"upload-alt-"+item.key} value={item.alt} maxLength={200} disabled={disabled} onChange={event=>changeAlt(item.key,event.target.value)}/>
            </div>
            <button type="button" className="nmad-product-secondary" aria-label={"Remove selected file "+item.file.name} disabled={disabled} onClick={()=>removeSelection(item.key)}><X size={16} aria-hidden="true"/></button>
          </div>)}
          <p className="nmad-edit-note">Describe what is shown in each image for shoppers using screen readers.</p>
          {progress&&<div role="status" className="nmad-media-progress"><progress max={progress.total} value={progress.done}/><span>{progress.done} of {progress.total} uploaded</span></div>}
          <div className="nmad-create-actions"><button type="button" className="nmad-product-secondary" disabled={disabled} onClick={clearSelected}>Clear selection</button>
            <button type="button" className="nmad-primary-btn" disabled={disabled||selected.some(item=>!validAlt(item.alt))} onClick={upload}><CloudUpload size={17} aria-hidden="true"/>{busy??(replacePhoto?"Replace image":selected.length===1?"Upload image":"Upload "+selected.length+" images")}</button>
          </div>
        </div>}
      </section>
      <section className="nmad-panel nmad-media-panel" aria-labelledby="gallery-heading">
        <div className="nmad-panel-header"><div><h2 id="gallery-heading">Image gallery</h2><p>The primary image appears first in the catalogue. Use the arrows to reorder the other images.</p></div></div>
        {galleryImages.length===0?<div className="nmad-product-empty"><ImagePlus size={30} aria-hidden="true"/><h3>No images yet</h3><p>Upload your first product image to display a thumbnail in Products.</p></div>:
          <div className="nmad-media-grid">{galleryImages.map((photo,index)=>{
            const position=secondary.findIndex(item=>item.id===photo.id);
            return <PhotoCard key={photo.id+":"+photo.url+":"+photo.alt} photo={photo} index={index} total={galleryImages.length} busy={disabled}
              onCommand={command} onReplace={startReplace} onRemove={setRemovePhoto} canUp={position>0} canDown={position>=0&&position<secondary.length-1}/>;
          })}</div>}
        {removePhoto&&<div className="nmad-media-confirm" role="alert" tabIndex={-1} ref={confirmRef}>
          <div><strong>Remove this image?</strong><p>{removePhoto.primary?"The next remaining image will become primary. ":""}It will be removed from the product gallery.</p></div>
          <div className="nmad-create-actions"><button type="button" disabled={disabled} className="nmad-product-secondary" onClick={()=>setRemovePhoto(null)}>Cancel</button>
            <button type="button" disabled={disabled} className="nmad-product-secondary nmad-media-remove" onClick={()=>command(removePhoto,"remove")}><Trash2 size={15} aria-hidden="true"/> Remove image</button></div>
        </div>}
        <p className="nmad-edit-note">{gallery.status==="active"?"Uploaded images can appear in the storefront immediately while the product is visible.":"Uploaded images remain private to authorized administrators while this product is unpublished."}</p>
      </section>
      <Link href="/admin/products" prefetch={false} className="nmad-product-secondary nmad-media-back"><ArrowLeft size={16} aria-hidden="true"/> Back to products</Link>
    </div>
  </>;
}
