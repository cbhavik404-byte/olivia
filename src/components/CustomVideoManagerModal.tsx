import React, { useEffect, useState } from "react";
import {
  Film,
  Upload,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  Sparkles,
  Download,
  FolderUp,
  Info,
  Image as ImageIcon,
} from "lucide-react";
import {
  AvatarCharacterId,
  CustomVideoEntry,
  VIDEO_SLOTS,
  VideoSlot,
  deleteCustomVideo,
  exportMediaPack,
  fetchCustomVideos,
  getActiveCharacter,
  importMediaPack,
  isImageMedia,
  setActiveCharacter,
  uploadCustomVideo,
} from "../services/customVideoService";

interface CustomVideoManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CHARACTERS: Array<{ id: AvatarCharacterId; label: string; desc: string }> = [
  { id: "realistic", label: "Realistic", desc: "Primary Realistic Companion (Default on open)" },
  { id: "purple", label: "Purple Vibe", desc: "Bundled purple animated set" },
  { id: "pink", label: "Pink Anime", desc: "Expressive pink stylized character set" },
];

export default function CustomVideoManagerModal({ isOpen, onClose }: CustomVideoManagerModalProps) {
  const [selectedChar, setSelectedChar] = useState<AvatarCharacterId>(() => getActiveCharacter());
  const [videos, setVideos] = useState<CustomVideoEntry[]>([]);
  const [uploadingSlot, setUploadingSlot] = useState<VideoSlot | null>(null);
  const [isPackBusy, setIsPackBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = async () => {
    const list = await fetchCustomVideos();
    setVideos(list);
  };

  useEffect(() => {
    if (isOpen) {
      setSelectedChar(getActiveCharacter());
      void loadAll();
    }
  }, [isOpen]);

  const handleSelectCharacter = (id: AvatarCharacterId) => {
    setSelectedChar(id);
    setActiveCharacter(id);
    setStatusMsg(`Switched active avatar character to "${id.toUpperCase()}".`);
  };

  const handleFileUpload = async (slot: VideoSlot, file?: File | null) => {
    if (!file) return;
    setUploadingSlot(slot);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const saved = await uploadCustomVideo(selectedChar, slot, file);
      await loadAll();
      setStatusMsg(
        `Saved ${slot} ${saved.mediaType === "image" ? "photo" : "video"} for ${selectedChar} (synced to server & browser backup).`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to upload custom media.");
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleDeleteSlot = async (slot: VideoSlot) => {
    setErrorMsg(null);
    await deleteCustomVideo(selectedChar, slot);
    await loadAll();
    setStatusMsg(`Reset ${slot} slot for ${selectedChar} to default.`);
  };

  const handleExportPack = async () => {
    setIsPackBusy(true);
    setErrorMsg(null);
    try {
      const count = await exportMediaPack();
      setStatusMsg(
        count > 0
          ? `Exported ${count} custom photo/video assets into your backup .json file!`
          : "No custom uploaded photos/videos found yet to export."
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Export failed.");
    } finally {
      setIsPackBusy(false);
    }
  };

  const handleImportPack = async (file?: File | null) => {
    if (!file) return;
    setIsPackBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const count = await importMediaPack(file);
      await loadAll();
      setStatusMsg(`Restored ${count} photo/video slots cleanly from backup pack!`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not read backup pack JSON.");
    } finally {
      setIsPackBusy(false);
    }
  };

  if (!isOpen) return null;

  const hasAnyRealisticOrPink = videos.some(
    (v) => v.characterId === "realistic" || v.characterId === "pink"
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 pointer-events-auto">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-[#090d16] border border-amber-500/30 shadow-[0_0_60px_rgba(245,158,11,0.2)] overflow-hidden text-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-white/10 bg-[#0d1424]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-300">
              <Film size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-wide">Avatar Photo &amp; Video Matrix</h2>
              <p className="text-[11px] font-mono text-white/55">
                Upload Photos (JPG/PNG/WebP) or Videos (MP4/WebM) for Looking, Thinking, Talking, Kiss, Crying &amp; Angry
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isPackBusy}
              onClick={handleExportPack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium cursor-pointer disabled:opacity-50"
              title="Download all custom photos and videos as a permanent .json backup pack"
            >
              <Download size={13} />
              <span>Export Pack</span>
            </button>
            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-medium cursor-pointer">
              <FolderUp size={13} />
              <span>Import Pack</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                disabled={isPackBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  void handleImportPack(f);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 custom-scrollbar">
          {!hasAnyRealisticOrPink && (
            <div className="px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-100/90 flex items-start gap-2.5">
              <Info size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-semibold text-amber-300">Realistic &amp; Pink Assets Status: </span>
                Your previous Realistic and Pink uploads belonged to an earlier browser remix and are not present in this restored workspace snapshot (only the Purple clips are bundled in repo). Upload your photos or videos below — every upload is now saved to both server storage and browser IndexedDB, and you can download a backup using <strong>Export Pack</strong>.
              </div>
            </div>
          )}

          {/* Character Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {CHARACTERS.map((char) => {
              const active = selectedChar === char.id;
              const charCount = videos.filter((v) => v.characterId === char.id).length;
              return (
                <button
                  key={char.id}
                  onClick={() => handleSelectCharacter(char.id)}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    active
                      ? "bg-amber-500/20 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)]"
                      : "bg-white/5 border-white/10 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{char.label}</span>
                    <div className="flex items-center gap-1.5">
                      {charCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300">
                          {charCount}/6
                        </span>
                      )}
                      {active && <CheckCircle2 size={15} className="text-amber-400" />}
                    </div>
                  </div>
                  <p className="text-[11px] text-white/50 mt-1">{char.desc}</p>
                </button>
              );
            })}
          </div>

          {statusMsg && (
            <div className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
              <Sparkles size={14} /> {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="px-4 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* 6-Slot Photo + Video Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {VIDEO_SLOTS.map((slot) => {
              const existing = videos.find(
                (v) => v.characterId === selectedChar && v.slot === slot.id
              );
              const isUploading = uploadingSlot === slot.id;
              const existingIsImg = isImageMedia(existing);
              return (
                <div
                  key={slot.id}
                  className="p-4 rounded-2xl bg-black/50 border border-white/10 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">{slot.label}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                          existing
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                            : "bg-white/10 text-white/50"
                        }`}
                      >
                        {existing ? (existingIsImg ? "Photo" : "Video") : "Default"}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/45 mt-1">{slot.desc}</p>
                  </div>

                  {existing?.urlPath && (
                    existingIsImg ? (
                      <img
                        src={existing.urlPath}
                        alt={`${selectedChar} ${slot.label}`}
                        className="w-full h-32 object-cover rounded-xl border border-white/10 bg-black"
                      />
                    ) : (
                      <video
                        src={existing.urlPath}
                        muted
                        loop
                        autoPlay
                        playsInline
                        className="w-full h-32 object-cover rounded-xl border border-white/10 bg-black"
                      />
                    )
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <label className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold cursor-pointer">
                      {isUploading ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <>
                          <Upload size={13} />
                          <ImageIcon size={13} />
                        </>
                      )}
                      {isUploading ? "Uploading..." : "Upload Photo / Video"}
                      <input
                        type="file"
                        accept="image/*,video/*"
                        className="hidden"
                        disabled={isUploading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleFileUpload(slot.id, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {existing && (
                      <button
                        onClick={() => void handleDeleteSlot(slot.id)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-white/60 hover:text-rose-300 cursor-pointer"
                        title="Remove custom media"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
