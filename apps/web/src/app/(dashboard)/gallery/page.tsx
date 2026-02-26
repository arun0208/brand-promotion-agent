"use client";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Image as ImageIcon,
  Download,
  X,
  Calendar,
  Sparkles,
  Film,
  Play,
} from "lucide-react";
import { api, getImageUrl } from "@/lib/api";
import { formatDate } from "@/lib/utils";

type GalleryFilter = "all" | "images" | "videos";

const isVideoFile = (path: string) =>
  /\.(mp4|webm|mov)$/i.test(path);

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
  const [selectedItem, setSelectedItem] = useState<Generation | null>(null);
  const [filter, setFilter] = useState<GalleryFilter>("all");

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

  const filteredGenerations = completedGenerations.filter((g) => {
    if (filter === "all") return true;
    const isVideo = g.imagePath ? isVideoFile(g.imagePath) : false;
    return filter === "videos" ? isVideo : !isVideo;
  });

  const imageCount = completedGenerations.filter((g) => g.imagePath && !isVideoFile(g.imagePath)).length;
  const videoCount = completedGenerations.filter((g) => g.imagePath && isVideoFile(g.imagePath)).length;

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold mb-2">Gallery</h1>
        <p className="text-muted-foreground mb-4">
          {completedGenerations.length} generated {completedGenerations.length === 1 ? "item" : "items"}
        </p>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2">
          {([
            { key: "all" as GalleryFilter, label: "All", count: completedGenerations.length },
            { key: "images" as GalleryFilter, label: "Images", count: imageCount },
            { key: "videos" as GalleryFilter, label: "Videos", count: videoCount },
          ]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilter(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                filter === tab.key
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.key === "videos" && <Film className="w-3.5 h-3.5" />}
              {tab.key === "images" && <ImageIcon className="w-3.5 h-3.5" />}
              {tab.label}
              <span className={`text-xs ${filter === tab.key ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                ({tab.count})
              </span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 rounded-lg animated-gradient flex items-center justify-center animate-pulse">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
        </div>
      ) : filteredGenerations.length === 0 ? (
        <div className="text-center py-20">
          <ImageIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-medium mb-2">
            {filter === "all" ? "No content yet" : `No ${filter} yet`}
          </h3>
          <p className="text-muted-foreground">
            Go to the Studio and create your first promotional content!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredGenerations.map((gen, i) => {
            const isVideo = gen.imagePath ? isVideoFile(gen.imagePath) : false;
            return (
              <motion.div
                key={gen.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.05 }}
                className="group cursor-pointer"
                onClick={() => setSelectedItem(gen)}
              >
                <div className="aspect-square rounded-xl overflow-hidden border border-border bg-card relative">
                  {isVideo ? (
                    <>
                      <video
                        src={getImageUrl(gen.imagePath!)}
                        className="w-full h-full object-cover"
                        muted
                        preload="metadata"
                      />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-12 h-12 rounded-full bg-black/50 flex items-center justify-center backdrop-blur-sm">
                          <Play className="w-6 h-6 text-white ml-0.5" />
                        </div>
                      </div>
                    </>
                  ) : (
                    <img
                      src={getImageUrl(gen.imagePath!)}
                      alt={gen.prompt}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                    <div className="absolute bottom-0 left-0 right-0 p-3">
                      <div className="flex items-center gap-1 mb-1">
                        {isVideo ? (
                          <Film className="w-3 h-3 text-purple-400" />
                        ) : (
                          <ImageIcon className="w-3 h-3 text-emerald-400" />
                        )}
                        <span className="text-white text-[10px] uppercase font-medium">
                          {isVideo ? "Video" : "Image"}
                        </span>
                      </div>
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
            );
          })}
        </div>
      )}

      {/* Lightbox */}
      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-8"
            onClick={() => setSelectedItem(null)}
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              className="relative max-w-3xl max-h-full bg-card rounded-2xl border border-border overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between p-4 border-b border-border">
                <div className="flex items-center gap-2">
                  {selectedItem.imagePath && isVideoFile(selectedItem.imagePath) ? (
                    <Film className="w-4 h-4 text-purple-400" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-emerald-400" />
                  )}
                  <span className="text-sm font-medium">
                    {selectedItem.imagePath && isVideoFile(selectedItem.imagePath) ? "Video" : "Image"} Details
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={getImageUrl(selectedItem.imagePath!)}
                    download
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-sm hover:bg-primary/20 transition-colors"
                  >
                    <Download className="w-4 h-4" /> Download
                  </a>
                  <button
                    onClick={() => setSelectedItem(null)}
                    className="w-8 h-8 rounded-lg hover:bg-secondary flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-4">
                {selectedItem.imagePath && isVideoFile(selectedItem.imagePath) ? (
                  <video
                    src={getImageUrl(selectedItem.imagePath)}
                    controls
                    autoPlay
                    className="w-full rounded-xl"
                  />
                ) : (
                  <img
                    src={getImageUrl(selectedItem.imagePath!)}
                    alt={selectedItem.prompt}
                    className="w-full rounded-xl"
                  />
                )}
                <p className="mt-4 text-sm text-muted-foreground">
                  {selectedItem.prompt}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {formatDate(selectedItem.createdAt)}
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
