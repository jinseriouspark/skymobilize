import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Cockpit base (Bloomberg / Linear / Vercel dark)
        bg: {
          base: '#05060a',      // 메인 배경 (거의 검정)
          panel: '#0c0e14',     // 패널 배경
          elev: '#11141c',      // 카드/엘리베이션
          hover: '#171b25',     // hover 상태
        },
        line: {
          DEFAULT: '#1f2430',   // 기본 보더
          strong: '#2a3142',    // 강조 보더
          glow: '#3b4a6b',      // 글로우 보더
        },
        ink: {
          high: '#e6edf6',      // 메인 텍스트
          mid: '#9aa4b8',       // 보조 텍스트
          low: '#5a6478',       // 캡션/뮤트
          dim: '#3a4254',       // 비활성
        },
        // 시맨틱 (재난/매칭/드론/자원)
        danger: {
          DEFAULT: '#ff3b4a',
          glow: '#ff5566',
          dim: '#5a1a22',
        },
        match: {
          DEFAULT: '#10ffa1',
          glow: '#3affb3',
          dim: '#0a4a30',
        },
        drone: {
          DEFAULT: '#4aa3ff',
          glow: '#7ec0ff',
          dim: '#1a3a5e',
        },
        asset: {
          DEFAULT: '#ffd84a',
          glow: '#ffe680',
          dim: '#5a4710',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Pretendard', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'SF Mono', 'monospace'],
        display: ['Inter', 'Pretendard', 'sans-serif'],
      },
      letterSpacing: {
        'cockpit': '0.08em',
        'micro': '0.18em',
      },
      boxShadow: {
        'panel': '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 0 0 1px rgba(255,255,255,0.02)',
        'glow-danger': '0 0 24px rgba(255, 59, 74, 0.35)',
        'glow-match': '0 0 24px rgba(16, 255, 161, 0.30)',
        'glow-drone': '0 0 24px rgba(74, 163, 255, 0.30)',
        'glow-asset': '0 0 24px rgba(255, 216, 74, 0.25)',
      },
      animation: {
        'pulse-slow': 'pulseGlow 2s ease-in-out infinite',
        'scan': 'scan 3s linear infinite',
        'blink': 'blink 1.2s steps(2, start) infinite',
      },
      keyframes: {
        pulseGlow: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.5', transform: 'scale(1.4)' },
        },
        scan: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100%)' },
        },
        blink: {
          'to': { visibility: 'hidden' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
