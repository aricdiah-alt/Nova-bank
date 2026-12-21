import { useEffect, useState } from "react";
import { avatarColourById, initialsFor } from "../lib/avatar";

interface UserAvatarProps {
  /** Uploaded profile picture URL, when the customer has one. */
  url?: string | null;
  name?: string | null;
  email?: string | null;
  /** Saved placeholder colour id, used behind the initials. */
  colourId?: string | null;
  /** Size classes, for example "h-11 w-11". */
  className?: string;
  /** Initials text size class, for example "text-sm". */
  textClassName?: string;
}

/**
 * Circular profile avatar. Shows the uploaded picture when there is one,
 * otherwise the customer's initials on their chosen colour, which acts as
 * the placeholder. Falls back to initials if the image fails to load.
 */
export default function UserAvatar({
  url,
  name,
  email,
  colourId,
  className = "h-11 w-11",
  textClassName = "text-sm",
}: UserAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);

  // A new picture URL deserves a fresh attempt to load.
  useEffect(() => {
    setImageFailed(false);
  }, [url]);

  const colour = avatarColourById(colourId);

  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full font-extrabold text-white shadow-lg ${colour.className} ${textClassName} ${className}`}
    >
      {url && !imageFailed ? (
        <img
          src={url}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        initialsFor(name, email)
      )}
    </span>
  );
}
