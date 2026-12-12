"use client";

import { Camera, ImageUp, Trash2, X } from "lucide-react";
import NextImage from "next/image";
import { useEffect, useId, useRef, useState } from "react";

type Props = {
  existingUrl?: string | null;
  memberName?: string;
  onPhotoChange?: () => void;
  submissionPending?: boolean;
};

const maxSide = 512;
const maxPayloadBytes = 180 * 1024;

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the selected image"));
    };
    image.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not prepare the selected image"));
    reader.readAsDataURL(blob);
  });
}

async function compressCanvas(canvas: HTMLCanvasElement) {
  for (const quality of [0.82, 0.72, 0.62]) {
    const blob = await canvasBlob(canvas, "image/webp", quality) ?? await canvasBlob(canvas, "image/jpeg", quality);
    if (blob && blob.size <= maxPayloadBytes) return { dataUrl: await blobToDataUrl(blob), size: blob.size };
  }

  throw new Error("Photo is still too large after compression. Try a clearer close-up photo.");
}

async function compressPhoto(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file");
  const image = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot resize the photo");
  context.drawImage(image, 0, 0, width, height);
  return compressCanvas(canvas);
}

function cameraSupported() {
  return Boolean(navigator.mediaDevices?.getUserMedia);
}

export function MemberPhotoField({ existingUrl, memberName, onPhotoChange, submissionPending }: Props) {
  const fallbackCaptureInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogTitleId = useId();
  const cameraRequest = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const submittingRef = useRef(false);
  const [preview, setPreview] = useState(existingUrl ?? "");
  const [dataUrl, setDataUrl] = useState("");
  const [removed, setRemoved] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [cameraStatus, setCameraStatus] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const initials = (memberName ?? "Member").trim().slice(0, 1).toUpperCase() || "M";
  const hasPendingPhotoChange = Boolean(dataUrl || removed);

  useEffect(() => {
    if (submissionPending !== undefined) submittingRef.current = submissionPending;
  }, [submissionPending]);

  function stopCamera() {
    cameraRequest.current++;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraReady(false);
    dialogRef.current?.close();
  }

  useEffect(() => {
    const request = cameraRequest;
    const stream = streamRef;
    return () => {
      request.current++;
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!hasPendingPhotoChange) return;
    const message = "You captured or changed a member photo but have not saved the profile yet.";
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (submittingRef.current) return;
      event.preventDefault();
      event.returnValue = message;
    };
    const guardNavigation = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(target instanceof HTMLAnchorElement)) return;
      if (target.target === "_blank" || target.href === window.location.href || target.getAttribute("href")?.startsWith("#")) return;
      if (window.confirm(`${message}\n\nLeave without saving?`)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const markSubmitting = () => {
      submittingRef.current = true;
    };

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("submit", markSubmitting, true);
    document.addEventListener("click", guardNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("submit", markSubmitting, true);
      document.removeEventListener("click", guardNavigation, true);
    };
  }, [hasPendingPhotoChange]);

  async function openCamera(deviceId = selectedDeviceId) {
    if (!cameraSupported()) {
      setStatus("Live camera is not supported here. Use upload photo instead.");
      fallbackCaptureInputRef.current?.click();
      return;
    }

    const dialog = dialogRef.current;
    const video = videoRef.current;
    if (!dialog || !video) return;
    if (!dialog.open) dialog.showModal();
    const request = ++cameraRequest.current;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    video.srcObject = null;
    setCameraReady(false);
    setCameraStatus("Starting camera…");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" },
      });
      if (cameraRequest.current !== request) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      if (cameraRequest.current !== request) return;
      setCameraReady(true);
      setCameraStatus("Center the member’s face in the preview.");
      const activeDeviceId = stream.getVideoTracks()[0]?.getSettings().deviceId;
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      if (cameraRequest.current !== request) return;
      const cameras = devices.filter((device) => device.kind === "videoinput");
      setCameraDevices(cameras);
      setSelectedDeviceId(activeDeviceId ?? deviceId ?? cameras[0]?.deviceId ?? "");
    } catch (error) {
      if (cameraRequest.current !== request) return;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      video.srcObject = null;
      setCameraStatus(error instanceof DOMException && error.name === "NotAllowedError" ? "Allow camera access in your browser, then reopen Capture photo." : "Could not start the camera. Try another camera or upload a photo.");
    }
  }

  async function chooseCamera(deviceId: string) {
    setSelectedDeviceId(deviceId);
    await openCamera(deviceId);
  }

  async function captureFromCamera() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraStatus("Camera preview is not ready yet.");
      return;
    }

    const request = cameraRequest.current;
    setCameraReady(false);
    setCameraStatus("Preparing captured photo…");
    const sourceSize = Math.min(video.videoWidth, video.videoHeight);
    const sourceX = Math.floor((video.videoWidth - sourceSize) / 2);
    const sourceY = Math.floor((video.videoHeight - sourceSize) / 2);
    const canvas = document.createElement("canvas");
    canvas.width = maxSide;
    canvas.height = maxSide;
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraStatus("This browser cannot capture the photo.");
      return;
    }
    context.drawImage(video, sourceX, sourceY, sourceSize, sourceSize, 0, 0, maxSide, maxSide);
    try {
      const compressed = await compressCanvas(canvas);
      if (cameraRequest.current !== request) return;
      setPreview(compressed.dataUrl);
      setDataUrl(compressed.dataUrl);
      onPhotoChange?.();
      setRemoved(false);
      setStatus(`Captured photo ready · ${Math.max(1, Math.round(compressed.size / 1024))} KB. Click Save profile to upload.`);
      stopCamera();
    } catch (error) {
      if (cameraRequest.current !== request) return;
      setCameraReady(true);
      setCameraStatus(error instanceof Error ? error.message : "Could not prepare captured photo");
    }
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setStatus("Preparing photo...");
    try {
      const compressed = await compressPhoto(file);
      setPreview(compressed.dataUrl);
      setDataUrl(compressed.dataUrl);
      onPhotoChange?.();
      setRemoved(false);
      setStatus(`Photo ready · ${Math.max(1, Math.round(compressed.size / 1024))} KB. Click Save profile to upload.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not prepare photo");
      if (fallbackCaptureInputRef.current) fallbackCaptureInputRef.current.value = "";
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    }
  }

  function removePhoto() {
    if (fallbackCaptureInputRef.current) fallbackCaptureInputRef.current.value = "";
    if (uploadInputRef.current) uploadInputRef.current.value = "";
    stopCamera();
    setPreview("");
    setDataUrl("");
    onPhotoChange?.();
    setRemoved(true);
    setStatus("Photo will be removed after saving.");
  }

  return <div className="member-photo-field">
    <input type="hidden" name="profile_photo_data_url" value={dataUrl}/>
    <input type="hidden" name="profile_photo_removed" value={removed ? "true" : ""}/>
    <div className="member-photo-preview" aria-label="Member photo preview">
      {preview ? <NextImage src={preview} alt={memberName ? `${memberName} profile photo` : "Member profile photo"} width={84} height={84} unoptimized/> : <span>{initials}</span>}
    </div>
    <div className="member-photo-actions">
      <button className="button secondary small" type="button" onClick={() => void openCamera()}><Camera size={14}/> Capture photo</button>
      <button className="button secondary small member-photo-upload" type="button" onClick={() => uploadInputRef.current?.click()}><ImageUp size={14}/> {preview ? "Upload replacement" : "Upload photo"}</button>
      {preview && <button className="button danger small" type="button" onClick={removePhoto}><Trash2 size={14}/> Remove</button>}
      <input ref={fallbackCaptureInputRef} type="file" accept="image/*" capture="user" hidden onChange={(event) => void choosePhoto(event.target.files?.[0])}/>
      <input ref={uploadInputRef} type="file" accept="image/*" hidden onChange={(event) => void choosePhoto(event.target.files?.[0])}/>
      {status && <small className="muted">{status}</small>}
      <dialog ref={dialogRef} className="member-camera-dialog" aria-labelledby={dialogTitleId} onCancel={(event) => { event.preventDefault(); stopCamera(); }}>
        <header className="member-camera-header">
          <h2 id={dialogTitleId}>Capture member photo</h2>
          <button type="button" className="button secondary small" aria-label="Close camera" onClick={stopCamera}><X size={16}/></button>
        </header>
        <video ref={videoRef} className="camera-preview" aria-label="Live camera preview" playsInline muted autoPlay/>
        <p className="muted member-camera-status" role="status">{cameraStatus}</p>
        {cameraDevices.length > 1 && <label className="camera-select">Camera
          <select value={selectedDeviceId} onChange={(event) => void chooseCamera(event.target.value)}>
            {cameraDevices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
          </select>
        </label>}
        <div className="camera-actions">
          <button className="button small" type="button" disabled={!cameraReady} onClick={() => void captureFromCamera()}><Camera size={14}/> Use this photo</button>
          <button className="button secondary small" type="button" onClick={stopCamera}><X size={14}/> Cancel</button>
        </div>
      </dialog>
    </div>
  </div>;
}
