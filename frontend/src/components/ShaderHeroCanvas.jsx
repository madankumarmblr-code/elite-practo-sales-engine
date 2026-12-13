import React, { useEffect, useRef } from 'react';

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec3 u_primary;
uniform vec3 u_accent;

float wave(vec2 p, float t, float freq, float phase) {
  return sin(p.x * freq + t + sin(p.y * (freq * 0.7) - t * 0.6) + phase);
}

void main() {
  vec2 uv = v_uv;
  vec2 m = (u_mouse - 0.5) * 0.25;
  float t = u_time * 0.45;

  float w1 = wave(uv + m, t, 3.2, 0.0) * 0.5 + 0.5;
  float w2 = wave(uv.yx - m * 0.6, t * 0.8, 4.1, 1.8) * 0.5 + 0.5;
  float glow = exp(-3.4 * distance(uv, vec2(0.75, 0.25) + m * 0.5));

  vec3 base = mix(vec3(0.06, 0.09, 0.22), u_primary, 0.55 + 0.35 * w1);
  vec3 ribbon = mix(base, u_accent, 0.22 * w2 + 0.38 * glow);

  float grid = smoothstep(0.985, 1.0, max(sin(uv.x * 70.0), sin(uv.y * 28.0)));
  vec3 color = ribbon + vec3(0.08, 0.14, 0.26) * grid * 0.45;
  gl_FragColor = vec4(color, 1.0);
}
`;

function hexToRgbNorm(hex = '#1E3A8A') {
  const clean = String(hex).replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0.12, 0.23, 0.54];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

/**
 * Procedural WebGL shader background (figma-shaders pattern: time + mouse uniforms,
 * static CSS gradient fallback when WebGL or reduced motion is active).
 */
export default function ShaderHeroCanvas({
  primaryColor = '#1E3A8A',
  accentColor = '#0EA5E9',
  className = '',
  style = {},
}) {
  const canvasRef = useRef(null);
  const mouseRef = useRef({ x: 0.5, y: 0.5 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const gl = canvas.getContext('webgl', { antialias: true, powerPreference: 'low-power' });
    if (!gl) return undefined;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return undefined;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return undefined;

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uMouse = gl.getUniformLocation(prog, 'u_mouse');
    const uPrimary = gl.getUniformLocation(prog, 'u_primary');
    const uAccent = gl.getUniformLocation(prog, 'u_accent');

    const rgbP = hexToRgbNorm(primaryColor);
    const rgbA = hexToRgbNorm(accentColor);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const onMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      mouseRef.current = {
        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height)),
      };
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    let rafId = 0;
    const t0 = performance.now();

    const draw = (now) => {
      resize();
      const elapsed = reduceMotion ? 1.5 : (now - t0) * 0.001;
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, mouseRef.current.x, mouseRef.current.y);
      gl.uniform3f(uPrimary, rgbP[0], rgbP[1], rgbP[2]);
      gl.uniform3f(uAccent, rgbA[0], rgbA[1], rgbA[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!reduceMotion) rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, [primaryColor, accentColor]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
        background: `linear-gradient(135deg, #0f172a 0%, ${primaryColor} 58%, ${accentColor} 100%)`,
        ...style,
      }}
      aria-hidden="true"
    />
  );
}
