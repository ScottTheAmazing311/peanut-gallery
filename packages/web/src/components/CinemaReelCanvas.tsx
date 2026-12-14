'use client';

import { useEffect, useRef } from 'react';
import type { ReelTheme } from '@/lib/catalog';
import { msToTimestamp } from '@peanut-gallery/shared';

interface CinemaReelCanvasProps {
  theme: ReelTheme;
  movieTitle: string;
  currentTimeMs: number;
  isPlaying: boolean;
  className?: string;
}

export function CinemaReelCanvas({
  theme,
  movieTitle,
  currentTimeMs,
  isPlaying,
  className = '',
}: CinemaReelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const t = currentTimeMs / 1000;

    ctx.clearRect(0, 0, w, h);

    if (theme === 'kubrick') {
      // Deep space gradient
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, w * 0.7);
      bg.addColorStop(0, '#171236');
      bg.addColorStop(0.55, '#070712');
      bg.addColorStop(1, '#020205');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Drifting starfield
      for (let i = 0; i < 110; i++) {
        const seed = i * 137.5;
        const sx = ((seed * 19 + t * (8 + (i % 5) * 4)) % (w + 40)) - 20;
        const sy = (Math.sin(seed) * 0.5 + 0.5) * h;
        const r = (i % 4 === 0 ? 1.8 : 1.0);
        const alpha = 0.3 + 0.65 * Math.abs(Math.sin(t * 1.2 + i));
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rotating Space Station Wheel
      ctx.save();
      ctx.translate(w * 0.5, h * 0.48);
      ctx.rotate(t * 0.18);
      ctx.strokeStyle = 'rgba(245, 185, 66, 0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 150, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 128, 0, Math.PI * 2);
      ctx.stroke();
      for (let s = 0; s < 8; s++) {
        const a = (s * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 32, Math.sin(a) * 32);
        ctx.lineTo(Math.cos(a) * 150, Math.sin(a) * 150);
        ctx.stroke();
      }
      ctx.restore();

      // The Monolith (1:4:9 silhouette)
      const monoW = 68;
      const monoH = 195;
      const monoX = w * 0.5 - monoW / 2;
      const monoY = h * 0.48 - monoH / 2 + Math.sin(t * 0.9) * 5;
      ctx.fillStyle = '#040407';
      ctx.fillRect(monoX, monoY, monoW, monoH);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(monoX, monoY, monoW, monoH);

      // HAL 9000 Eye (left side panel)
      const hx = w * 0.22;
      const hy = h * 0.48;
      const pulse = 0.8 + Math.sin(t * 3.2) * 0.2;
      const halGlow = ctx.createRadialGradient(hx, hy, 4, hx, hy, 56);
      halGlow.addColorStop(0, `rgba(255, 230, 120, ${pulse})`);
      halGlow.addColorStop(0.28, `rgba(255, 45, 45, ${0.9 * pulse})`);
      halGlow.addColorStop(0.6, 'rgba(180, 10, 20, 0.25)');
      halGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = halGlow;
      ctx.beginPath();
      ctx.arc(hx, hy, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(hx, hy, 34, 0, Math.PI * 2);
      ctx.stroke();

      // Stargate streaks (after 32s)
      if (t > 30) {
        const intensity = Math.min(1, (t - 30) / 8);
        for (let k = 0; k < 24; k++) {
          const yPos = ((k * 23 + t * 90) % h);
          ctx.fillStyle = `hsla(${(k * 24 + t * 80) % 360}, 90%, 60%, ${0.14 * intensity})`;
          ctx.fillRect(0, yPos, w, 4);
        }
      }
    } else if (theme === 'matrix') {
      ctx.fillStyle = '#030b07';
      ctx.fillRect(0, 0, w, h);

      // Perspective digital grid
      ctx.strokeStyle = 'rgba(56, 232, 208, 0.14)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = (t * 28) % 48; gy < h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Matrix rain streams
      const chars = 'アイウエオカキクケコサシスセソ01948273';
      ctx.font = 'bold 14px monospace';
      for (let col = 0; col < 38; col++) {
        const x = col * 26 + 10;
        const speed = 45 + (col % 7) * 18;
        const headY = ((t * speed + col * 67) % (h + 180)) - 60;
        for (let row = 0; row < 12; row++) {
          const y = headY - row * 16;
          if (y < 0 || y > h) continue;
          const ch = chars[(col * 7 + row + Math.floor(t * 6)) % chars.length];
          ctx.fillStyle =
            row === 0
              ? '#d1fae5'
              : `rgba(16, 215, 130, ${Math.max(0.06, 0.85 - row * 0.075)})`;
          ctx.fillText(ch, x, y);
        }
      }

      // Bullet-time ripple rings
      const bx = w * 0.5 + Math.cos(t * 0.8) * 90;
      const by = h * 0.46 + Math.sin(t * 1.1) * 30;
      for (let r = 0; r < 4; r++) {
        const rad = ((t * 50 + r * 35) % 140) + 12;
        ctx.strokeStyle = `rgba(56, 232, 208, ${Math.max(0, 0.5 - rad / 280)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (theme === 'noir') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#140926');
      grad.addColorStop(0.55, '#1d1030');
      grad.addColorStop(1, '#08050d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Glowing cyberpunk sun / hologram billboard
      const sun = ctx.createRadialGradient(w * 0.72, h * 0.32, 10, w * 0.72, h * 0.32, 160);
      sun.addColorStop(0, 'rgba(255, 94, 108, 0.55)');
      sun.addColorStop(0.5, 'rgba(245, 185, 66, 0.18)');
      sun.addColorStop(1, 'transparent');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);

      // Megastructure pyramids & skyline
      ctx.fillStyle = '#090711';
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h);
      ctx.lineTo(w * 0.38, h * 0.34);
      ctx.lineTo(w * 0.62, h);
      ctx.closePath();
      ctx.fill();

      // Tiny lit skyscraper windows
      for (let b = 0; b < 16; b++) {
        const bx = b * 64 + 10;
        const bh = 90 + ((b * 47) % 160);
        ctx.fillStyle = '#0c0916';
        ctx.fillRect(bx, h - bh, 46, bh);
        ctx.fillStyle = b % 2 === 0 ? 'rgba(245, 185, 66, 0.45)' : 'rgba(56, 232, 208, 0.4)';
        for (let wy = h - bh + 12; wy < h - 20; wy += 16) {
          if ((wy + b) % 3 !== 0) {
            ctx.fillRect(bx + 8, wy, 28, 3);
          }
        }
      }

      // Flying spinner headlight beam
      const carX = ((t * 140) % (w + 260)) - 130;
      const carY = h * 0.36 + Math.sin(t * 2) * 14;
      const beam = ctx.createLinearGradient(carX, carY, carX + 180, carY + 35);
      beam.addColorStop(0, 'rgba(255, 220, 150, 0.65)');
      beam.addColorStop(1, 'transparent');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(carX, carY);
      ctx.lineTo(carX + 180, carY + 15);
      ctx.lineTo(carX + 160, carY + 48);
      ctx.closePath();
      ctx.fill();

      // Falling rain streaks
      ctx.strokeStyle = 'rgba(180, 220, 255, 0.25)';
      ctx.lineWidth = 1;
      for (let r = 0; r < 75; r++) {
        const rx = ((r * 37 + t * 50) % w);
        const ry = ((r * 53 + t * 340) % h);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 6, ry + 18);
        ctx.stroke();
      }
    } else if (theme === 'jurassic') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#170f04');
      grad.addColorStop(0.6, '#261705');
      grad.addColorStop(1, '#090704');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Amber radar sweep
      const cx = w * 0.5;
      const cy = h * 0.48;
      for (let ring = 1; ring <= 4; ring++) {
        ctx.strokeStyle = 'rgba(245, 185, 66, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, ring * 48, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Seismic water cup ripples synced to periodic stomp
      const stompPhase = (t * 0.85) % 1;
      for (let k = 0; k < 3; k++) {
        const rp = (stompPhase + k * 0.22) % 1;
        ctx.strokeStyle = `rgba(245, 185, 66, ${(1 - rp) * 0.7})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rp * 180, rp * 82, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Sweeping radar hand
      const angle = t * 1.4;
      ctx.strokeStyle = 'rgba(56, 232, 208, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * 190, cy + Math.sin(angle) * 190);
      ctx.stroke();
    } else if (theme === 'jaws') {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#041224');
      sky.addColorStop(0.48, '#082544');
      sky.addColorStop(0.52, '#03152a');
      sky.addColorStop(1, '#020812');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Moon glow
      const moon = ctx.createRadialGradient(w * 0.76, h * 0.24, 8, w * 0.76, h * 0.24, 90);
      moon.addColorStop(0, 'rgba(230, 244, 255, 0.9)');
      moon.addColorStop(0.4, 'rgba(56, 189, 248, 0.2)');
      moon.addColorStop(1, 'transparent');
      ctx.fillStyle = moon;
      ctx.fillRect(0, 0, w, h);

      // Dorsal fin slicing across water
      const finX = ((t * 70) % (w + 160)) - 80;
      const finY = h * 0.54 + Math.sin(t * 3) * 4;
      ctx.fillStyle = '#02060c';
      ctx.beginPath();
      ctx.moveTo(finX, finY + 12);
      ctx.quadraticCurveTo(finX + 18, finY - 38, finX + 36, finY - 46);
      ctx.quadraticCurveTo(finX + 30, finY - 12, finX + 46, finY + 12);
      ctx.closePath();
      ctx.fill();

      // Animated waves
      for (let layer = 0; layer < 4; layer++) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.15 + layer * 0.08})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const y = h * (0.54 + layer * 0.09) + Math.sin(x * 0.02 + t * (1.5 + layer * 0.4) + layer) * 8;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else {
      // Shining — symmetrical Overlook corridor + geometric carpet motif
      ctx.fillStyle = '#180709';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.44;
      const zoom = 1 + ((t * 0.25) % 1) * 0.35;
      for (let d = 0; d < 7; d++) {
        const scale = Math.pow(0.74, d) * zoom;
        const rw = w * scale;
        const rh = h * scale;
        ctx.strokeStyle = d % 2 === 0 ? 'rgba(245, 185, 66, 0.38)' : 'rgba(255, 94, 108, 0.38)';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - rw / 2, cy - rh / 2, rw, rh);
      }
      // Diagonal perspective lines
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(cx, cy);
      ctx.moveTo(w, 0); ctx.lineTo(cx, cy);
      ctx.moveTo(0, h); ctx.lineTo(cx, cy);
      ctx.moveTo(w, h); ctx.lineTo(cx, cy);
      ctx.stroke();
    }

    // Subtle cinema vignette + letterbox bars
    const vignette = ctx.createRadialGradient(w / 2, h / 2, w * 0.24, w / 2, h / 2, w * 0.65);
    vignette.addColorStop(0, 'transparent');
    vignette.addColorStop(1, 'rgba(0,0,0,0.68)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    // Subtle top-left reel telemetry badge
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fillRect(16, 14, 240, 26);
    ctx.fillStyle = isPlaying ? '#38e8d0' : '#f5b942';
    ctx.beginPath();
    ctx.arc(28, 27, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `REEL • ${movieTitle.toUpperCase().slice(0, 18)}  ${msToTimestamp(currentTimeMs)}`,
      40,
      31,
    );
  }, [theme, movieTitle, currentTimeMs, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      width={960}
      height={540}
      className={`h-full w-full object-cover ${className}`}
    />
  );
}
