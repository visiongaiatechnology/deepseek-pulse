/** Official DeepSeek Pulse emblem, inlined by the client build as a data URL. */

import emblem from '../../assets/deepseek-pulse-mark.png';

export function PulseMark({ size = 16, className, title }) {
  return (
    <img
      src={emblem}
      width={size}
      height={size}
      className={className}
      alt={title ?? ''}
      role={title === undefined ? undefined : 'img'}
      aria-hidden={title === undefined ? 'true' : undefined}
      draggable={false}
      decoding="async"
      style={{ display: 'block' }}
    />
  );
}
