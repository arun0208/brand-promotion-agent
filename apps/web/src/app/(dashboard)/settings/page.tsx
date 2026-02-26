"use client";
import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Camera,
  Upload,
  Check,
  Loader2,
  User,
  Palette,
  Shield,
  Save,
  Film,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth-store";
import { useChatStore } from "@/stores/chat-store";
import { api } from "@/lib/api";

export default function SettingsPage() {
  const { user, setUser } = useAuthStore();
  const { generationMode, setGenerationMode } = useChatStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(user?.name || "");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");

  // Brand profile fields
  const [faceDescription, setFaceDescription] = useState("");
  const [bodyType, setBodyType] = useState("");
  const [skinTone, setSkinTone] = useState("");
  const [hair, setHair] = useState("");
  const [clothingStyle, setClothingStyle] = useState("");
  const [aesthetic, setAesthetic] = useState("");
  const [colorPalette, setColorPalette] = useState("");
  const [neverShow, setNeverShow] = useState("");
  const [alwaysInclude, setAlwaysInclude] = useState("");

  useEffect(() => {
    api.getProfile().then((profile) => {
      const bp = profile.brandProfile || {};
      setFaceDescription(bp.identity?.faceDescription || "");
      setBodyType(bp.identity?.bodyType || "");
      setSkinTone(bp.identity?.skinTone || "");
      setHair(bp.identity?.hair || "");
      setClothingStyle(bp.style?.clothingStyle || "");
      setAesthetic(bp.style?.aesthetic || "");
      setColorPalette(bp.style?.colorPalette?.join(", ") || "");
      setNeverShow(bp.constraints?.neverShow?.join(", ") || "");
      setAlwaysInclude(bp.constraints?.alwaysInclude?.join(", ") || "");
    }).catch(() => {});
  }, []);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Preview
    const reader = new FileReader();
    reader.onload = (e) => setPhotoPreview(e.target?.result as string);
    reader.readAsDataURL(file);

    // Upload
    setUploading(true);
    try {
      await api.uploadPhoto(file);
      setSuccess("Photo uploaded successfully!");
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      alert(err.message || "Failed to upload photo");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateProfile({
        name,
        brandProfile: {
          identity: {
            faceDescription,
            bodyType,
            skinTone,
            hair,
          },
          style: {
            clothingStyle,
            aesthetic,
            colorPalette: colorPalette
              .split(",")
              .map((c) => c.trim())
              .filter(Boolean),
          },
          constraints: {
            neverShow: neverShow
              .split(",")
              .map((c) => c.trim())
              .filter(Boolean),
            alwaysInclude: alwaysInclude
              .split(",")
              .map((c) => c.trim())
              .filter(Boolean),
          },
        },
      });
      setUser({ ...user!, ...updated });
      setSuccess("Profile saved successfully!");
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      alert(err.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl">
      <h1 className="text-2xl font-bold mb-8">Settings</h1>

      {success && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center gap-2"
        >
          <Check className="w-4 h-4" /> {success}
        </motion.div>
      )}

      {/* Reference Photo */}
      <section className="mb-10">
        <div className="flex items-center gap-2 mb-4">
          <Camera className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Reference Photo</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Upload a clear photo of yourself. The AI will use this to generate
          images that look like you.
        </p>

        <div className="flex items-center gap-6">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="w-32 h-32 rounded-2xl border-2 border-dashed border-border bg-secondary/50 flex flex-col items-center justify-center cursor-pointer hover:border-primary/50 hover:bg-secondary transition-all"
          >
            {photoPreview ? (
              <img
                src={photoPreview}
                alt="Preview"
                className="w-full h-full rounded-2xl object-cover"
              />
            ) : uploading ? (
              <Loader2 className="w-8 h-8 text-muted-foreground animate-spin" />
            ) : (
              <>
                <Upload className="w-6 h-6 text-muted-foreground mb-1" />
                <span className="text-xs text-muted-foreground">Upload</span>
              </>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePhotoUpload}
            className="hidden"
          />
          <div className="text-sm text-muted-foreground">
            <p>Accepted: JPG, PNG, WebP</p>
            <p>Max size: 10MB</p>
            <p>Tip: Use a clear, well-lit face photo</p>
          </div>
        </div>
      </section>

      {/* Profile */}
      <section className="mb-10">
        <div className="flex items-center gap-2 mb-4">
          <User className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Profile</h2>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
        </div>
      </section>

      {/* Brand Identity */}
      <section className="mb-10">
        <div className="flex items-center gap-2 mb-4">
          <Palette className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Brand Identity</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Describe your personal brand so the AI can create consistent content.
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Face Description
            </label>
            <input
              value={faceDescription}
              onChange={(e) => setFaceDescription(e.target.value)}
              placeholder="e.g., Young South Asian male, clean-shaven, sharp jawline, warm brown eyes"
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">
                Body Type
              </label>
              <input
                value={bodyType}
                onChange={(e) => setBodyType(e.target.value)}
                placeholder="e.g., athletic, medium build"
                className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">
                Skin Tone
              </label>
              <input
                value={skinTone}
                onChange={(e) => setSkinTone(e.target.value)}
                placeholder="e.g., warm brown"
                className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Hair</label>
            <input
              value={hair}
              onChange={(e) => setHair(e.target.value)}
              placeholder="e.g., dark black, short, styled with slight volume on top"
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Clothing Style
            </label>
            <input
              value={clothingStyle}
              onChange={(e) => setClothingStyle(e.target.value)}
              placeholder="e.g., casual modern, fitted t-shirts, clean sneakers"
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Visual Aesthetic
            </label>
            <input
              value={aesthetic}
              onChange={(e) => setAesthetic(e.target.value)}
              placeholder="e.g., clean, aspirational, Instagram-native, natural lighting"
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Color Palette (comma-separated)
            </label>
            <input
              value={colorPalette}
              onChange={(e) => setColorPalette(e.target.value)}
              placeholder="e.g., deep navy, crisp white, earth tones, muted pastels"
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
        </div>
      </section>

      {/* Default Generation Mode */}
      <section className="mb-10">
        <div className="flex items-center gap-2 mb-4">
          <Film className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Default Generation Mode</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Choose the default output type when you start a new session in the Studio.
        </p>
        <select
          value={generationMode}
          onChange={(e) => setGenerationMode(e.target.value as "image" | "video")}
          className="w-full max-w-xs px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
        >
          <option value="image">Image (Default)</option>
          <option value="video">Video (Kling AI)</option>
        </select>
      </section>

      {/* Constraints */}
      <section className="mb-10">
        <div className="flex items-center gap-2 mb-4">
          <Shield className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Content Guidelines</h2>
        </div>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Never Show (comma-separated)
            </label>
            <input
              value={neverShow}
              onChange={(e) => setNeverShow(e.target.value)}
              placeholder="e.g., explicit content, political symbols, competitor products"
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Always Include (comma-separated)
            </label>
            <input
              value={alwaysInclude}
              onChange={(e) => setAlwaysInclude(e.target.value)}
              placeholder="e.g., natural skin texture, product clearly visible, lifestyle context"
              className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
        </div>
      </section>

      {/* Save */}
      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-primary-foreground font-medium hover:bg-primary/90 disabled:opacity-50 transition-all"
      >
        {saving ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Save className="w-4 h-4" />
        )}
        Save Changes
      </button>
    </div>
  );
}
