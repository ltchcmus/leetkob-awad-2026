/// <reference types="vite/client" />

declare module '*.cpp?raw' {
  const source: string;
  export default source;
}
