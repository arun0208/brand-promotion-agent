"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Image as ImageIcon,
  MessageSquare,
  Camera,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth-store";
import { api } from "@/lib/api";

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const [stats, setStats] = useState({ generations: 0, hasPhoto: false });

  useEffect(() => {
    api.getGenerations().then((gens) => {
      setStats((s) => ({ ...s, generations: gens.length }));
    }).catch(() => {});
    api.getProfile().then((profile) => {
      setStats((s) => ({ ...s, hasPhoto: !!profile.activePhoto }));
    }).catch(() => {});
  }, []);

  const cards = [
    {
      title: "Start Creating",
      desc: "Open the Studio to chat with the AI agent and generate promotional content.",
      icon: MessageSquare,
      href: "/studio",
      color: "from-violet-500 to-purple-600",
    },
    {
      title: "View Gallery",
      desc: `You have ${stats.generations} generated images. Browse, download, and manage your content.`,
      icon: ImageIcon,
      href: "/gallery",
      color: "from-blue-500 to-cyan-500",
    },
    {
      title: stats.hasPhoto ? "Photo Ready" : "Upload Photo",
      desc: stats.hasPhoto
        ? "Your reference photo is set. Update it anytime in Settings."
        : "Upload a reference photo so the AI can generate images with your face.",
      icon: Camera,
      href: "/settings",
      color: stats.hasPhoto
        ? "from-emerald-500 to-green-500"
        : "from-amber-500 to-orange-500",
    },
  ];

  return (
    <div className="p-8 max-w-5xl">
      {/* Welcome */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h1 className="text-3xl font-bold mb-2">
          Welcome back, {user?.name?.split(" ")[0] || "Creator"} ✨
        </h1>
        <p className="text-muted-foreground text-lg">
          Ready to create some amazing brand content?
        </p>
      </motion.div>

      {/* Quick action cards */}
      <div className="grid md:grid-cols-3 gap-6 mb-12">
        {cards.map((card, i) => (
          <motion.div
            key={card.title}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
          >
            <Link
              href={card.href}
              className="group block rounded-2xl border border-border bg-card p-6 hover:border-primary/30 transition-all duration-300"
            >
              <div
                className={`w-12 h-12 rounded-xl bg-gradient-to-br ${card.color} flex items-center justify-center mb-4`}
              >
                <card.icon className="w-6 h-6 text-white" />
              </div>
              <h3 className="text-lg font-semibold mb-2 group-hover:text-primary transition-colors">
                {card.title}
              </h3>
              <p className="text-sm text-muted-foreground mb-4">{card.desc}</p>
              <div className="flex items-center gap-1 text-sm text-primary font-medium">
                Open <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          </motion.div>
        ))}
      </div>

      {/* Quick tip */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
        className="rounded-xl border border-primary/20 bg-primary/5 p-6 flex items-start gap-4"
      >
        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold mb-1">Quick Tip</h3>
          <p className="text-sm text-muted-foreground">
            In the Studio, just type naturally like:{" "}
            <span className="text-foreground font-medium">
              &ldquo;Create a Nike Air Zoom promotional post for marathon runners&rdquo;
            </span>
            . The AI will research the brand, plan the creative, and generate a
            professional image with your face and brand elements.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
