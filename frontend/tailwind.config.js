/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#080c0d',
          900: '#0b1012',
          850: '#0e1517',
          800: '#11191b',
          750: '#141d1f',
          700: '#172123',
          600: '#1d2a2c',
        },
        jade: {
          DEFAULT: '#62b6a2',
          soft: '#8ecfbe',
          deep: '#3d7f70',
        },
        gold: {
          DEFAULT: '#b99a62',
          soft: '#d8c092',
        },
        vermilion: '#c96b5b',
        pine: '#6da98b',
        amber: '#c7a66a',
        parchment: '#e8ece7',
        slateblue: '#9aa9a3',
      },
      fontFamily: {
        serif: ['"Source Han Serif SC"', '"Noto Serif SC"', 'Songti SC', 'SimSun', 'serif'],
        sans: ['"Source Han Sans SC"', '"Noto Sans SC"', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'Menlo', 'monospace'],
      },
      borderColor: {
        subtle: '#263436',
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(255,255,255,0.02) inset, 0 12px 32px -24px rgba(0,0,0,0.9)',
      },
    },
  },
  plugins: [],
}
