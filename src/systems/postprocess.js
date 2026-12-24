/**
 * Lightweight single-pass film grain + vignette + mood tint shader pass.
 * Runs as a single fullscreen draw on Medium/High; skipped on Low.
 */

export const MoodPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.045 },
    uVignette: { value: 0.62 },
    uAlertTint: { value: 0.0 },     // red pulse when spotted / heartbeat
    uStunFlash: { value: 0.0 },     // brief warm white pop on comic impact
    uBlackout: { value: 0.0 },      // extra dim during blackout / hiding
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uAlertTint;
    uniform float uStunFlash;
    uniform float uBlackout;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle vignette around screen edges
      vec2 centered = vUv - 0.5;
      float dist = length(centered * vec2(1.05, 1.25));
      float vig = smoothstep(0.32, 0.92, dist);
      col *= 1.0 - vig * uVignette;

      // Heartbeat / danger red edge pulse
      if (uAlertTint > 0.001) {
        vec3 redTint = vec3(0.55, 0.04, 0.03);
        col = mix(col, redTint, vig * uAlertTint * 0.68);
      }

      // Blackout / hiding dim
      if (uBlackout > 0.001) {
        col *= 1.0 - uBlackout * 0.45;
      }

      // Brief impact flash
      col += vec3(0.95, 0.85, 0.6) * uStunFlash * 0.35;

      // Animated film grain (coarse, lightweight)
      float n = hash(vUv * 420.0 + vec2(fract(uTime * 13.7), fract(uTime * 7.3))) - 0.5;
      col += n * uGrain;

      // Slight moody teal-shadow / warm-highlight lift
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, col * vec3(0.92, 0.96, 1.05), smoothstep(0.35, 0.0, luma) * 0.25);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};
