import React from 'react';

import { Avatar } from '@/src/components/ui/Avatar';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { PostAuthor } from '@/src/lib/api/posts';

const tones = ['back', 'arms', 'legs', 'core', 'chest', 'shoulders'] as const;

/** Give people without photos a consistent colour across posts and reactions. */
export function FeedAvatar({ author, size }: { author: PostAuthor; size: number }) {
  const c = useThemeColors();
  let hash = 0;
  for (let i = 0; i < author.id.length; i++) hash = (hash * 31 + author.id.charCodeAt(i)) >>> 0;
  const tone = c.parts[tones[hash % tones.length]];
  return <Avatar uri={author.avatar_url || null} name={author.name || author.username} bg={tone.bg} fg={tone.fg} size={size} />;
}
