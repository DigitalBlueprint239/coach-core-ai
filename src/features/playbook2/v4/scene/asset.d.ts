declare module '*.glb?inline&url' {
  const dataUrl: string;
  export default dataUrl;
}
declare module '*.glb?url' {
  const url: string;
  export default url;
}
