"use client";

import { useEffect, useState } from "react";
import {
  addToWatchlist,
  isInWatchlist,
  removeFromWatchlistByMedia,
  subscribeToWatchlist,
} from "../lib/watchlist";
import type { MediaType } from "../lib/media";
import AddToShelfButton, { toShelfMediaId } from "./AddToShelfButton";

// Kept under its old name so existing pages need no change: it is now the "Add to Shelf" button,
// with the watchlist (Films/Shows to watch, Reading shelf) as the default shelf.
type AddToWatchlistButtonProps = {
  movie: {
    id: string;
    mediaType?: MediaType;
    title: string;
    year: number;
    poster?: string;
    director?: string;
    genres?: string[];
    runtime?: number;
    voteAverage?: number;
  };
};

export default function AddToWatchlistButton({
  movie,
  variant = "button",
  style,
}: AddToWatchlistButtonProps & { variant?: "button" | "icon"; style?: React.CSSProperties }) {
  const mediaType = movie.mediaType || "movie";
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setAdded(isInWatchlist(movie.id, mediaType));
    return subscribeToWatchlist(() => setAdded(isInWatchlist(movie.id, mediaType)));
  }, [movie.id, mediaType]);

  function toggle() {
    if (added) {
      removeFromWatchlistByMedia(movie.id, mediaType);
      setAdded(false);
    } else {
      addToWatchlist({ ...movie, mediaType });
      setAdded(true);
    }
  }

  if (mediaType === "short_film") return null;
  return (
    <AddToShelfButton
      media={{
        mediaType,
        mediaId: toShelfMediaId(movie.id),
        title: movie.title,
        posterUrl: movie.poster ?? null,
        year: movie.year > 0 ? String(movie.year) : null,
        author: mediaType === "book" ? movie.director ?? null : null,
      }}
      defaultShelf={{ on: added, toggle }}
      variant={variant}
      style={style}
    />
  );
}
