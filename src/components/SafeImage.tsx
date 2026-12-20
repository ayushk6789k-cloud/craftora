import React, { useState, useEffect } from 'react';
import { DEFAULT_IMAGES, normalizeImageUrl } from '../utils/images';

interface SafeImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  fallbackSrc?: string;
  priority?: boolean;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  fallbackSrc = DEFAULT_IMAGES.product,
  alt = '',
  className = '',
  priority = false,
  ...rest
}) => {
  const resolvedInitial = normalizeImageUrl(src, fallbackSrc);
  const [imgSrc, setImgSrc] = useState<string>(resolvedInitial);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [failedOnce, setFailedOnce] = useState<boolean>(false);

  useEffect(() => {
    const next = normalizeImageUrl(src, fallbackSrc);
    setImgSrc(next);
    setFailedOnce(false);
    setLoaded(false);
  }, [src, fallbackSrc]);

  const handleError = () => {
    if (!failedOnce && imgSrc !== fallbackSrc) {
      setFailedOnce(true);
      setImgSrc(fallbackSrc);
    } else {
      setLoaded(true);
    }
  };

  return (
    <img
      {...rest}
      src={imgSrc}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={handleError}
      className={`${className} transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-85'}`}
    />
  );
};
