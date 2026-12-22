'use client';

import Image from 'next/image';
import { useState } from 'react';

interface ProfileAvatarProps {
  alt: string;
  className: string;
  src?: string;
  fallbackText?: string;
}

export const PROFILE_PHOTO_SRC = '/images/profile-pic.jpg';

export default function ProfileAvatar({
  alt,
  className,
  src = PROFILE_PHOTO_SRC,
  fallbackText = 'NP',
}: ProfileAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <div className={`relative overflow-hidden rounded-full ${className}`}>
      {failedSrc === src ? (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center bg-[var(--color-primary-tint)] text-sm font-semibold text-[var(--color-primary)]"
        >
          {fallbackText}
        </span>
      ) : (
        <Image
          src={src}
          alt={alt}
          width={96}
          height={96}
          priority
          unoptimized
          onError={() => setFailedSrc(src)}
          className="h-full w-full translate-x-[-20%] translate-y-[7%] scale-[1.5] rounded-full object-cover"
        />
      )}
    </div>
  );
}
