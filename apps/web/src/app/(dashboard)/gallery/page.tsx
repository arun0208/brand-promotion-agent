"use client";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Image as ImageIcon,
  Download,
  X,
  Calendar,
  Sparkles,
} from "lucide-react";
import { api, getImageUrl } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface Generation {
  id: string;
  prompt: string;
  imagePath: string | null;
  status: string;
  metadata: any;
  createdAt: number;
}

export default function GalleryPage() {
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState<Generation | null>(null);

  useEffect(() => {
    api
      .getGenerations()
      .then(setGenerations)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const completedGenerations = generations.filter(
    (g) => g.status === "completed" && g.imagePath,
  );

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold mb-2">Gallery</h1>
        <p className="text-muted-foreground">
          {completedGenerations.length} generated images
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 rounded-lg animated-gradient flex items-center justify-center animate-pulse">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
        </div>
      ) : completedGenerations.length === 0 ? (
        <div className="text-center py-20">
          <ImageIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-medium mb-2">No images yet</h3>
          <p className="text-muted-foreground">
            Go to the Studio and create your first promotional image!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {completedGenerations.map((gen, i) => (
            <motion.div
              key={gen.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.05 }}
              className="group cursor-pointer"
              onClick={() => setSelectedImage(gen)}
            >
              <div className="aspect-square rounded-xl overflow-hidden border border-border bg-card relative">
                <img
                  src={getImageUrl(gen.imagePath!)}
                  alt={gen.prompt}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                  <div className="absolute bottom-0 left-0 right-0 p-3">
                    <p className="text-white text-xs line-clamp-2">
                      {gen.prompt}
                    </p>
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {formatDate(gen.createdAt)}
              </p>
            </motion.div>
          ))}
        </div>
      )}

      {/* Lightbox */}
      <AnimatePresence>
        {selectedImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-8"
            onClick={() => setSelectedImage(null)}
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              className="relative max-w-3xl max-h-full bg-card rounded-2xl border border-border overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between p-4 border-b border-border">
                <span className="text-sm font-medium">Image Details</span>
                <div className="flex items-center gap-2">
                  <a
                    href={getImageUrl(selectedImage.imagePath!)}
                    download
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-sm hover:bg-primary/20 transition-colors"
                  >
                    <Download className="w-4 h-4" /> Download
                  </a>
                  <button
                    onClick={() => setSelectedImage(null)}
                    className="w-8 h-8 rounded-lg hover:bg-secondary flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-4">
                <img
                  src={getImageUrl(selectedImage.imagePath!)}
                  alt={selectedImage.prompt}
                  className="w-full rounded-xl"
                />
                <p className="mt-4 text-sm text-muted-foreground">
                  {selectedImage.prompt}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {formatDate(selectedImage.createdAt)}
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
