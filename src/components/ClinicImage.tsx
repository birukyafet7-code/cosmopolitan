import {useState} from 'react';
import {Stethoscope} from 'lucide-react';

interface ClinicImageProps {
  src?: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
  priority?: boolean;
}

export function ClinicImage({
  src,
  alt,
  fallbackTitle,
  className = '',
  priority = false,
}: ClinicImageProps) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-[#EAF1FB] text-[#16428B] p-6 text-center ${className}`}
      >
        <Stethoscope className="w-8 h-8 mb-2 text-[#16428B]/70" aria-hidden="true" />
        <span className="text-sm font-semibold">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
