import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { cpSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { writeStoreBootstrapPages } from './scripts/generate-store-search-pages.mjs'

function publicStoreBootstrap(){
  let directory;
  return {
    name:'elite-public-store-bootstrap',apply:'build',enforce:'post',
    configResolved(config){directory=resolve(config.root,config.build.outDir)},
    closeBundle(){
      const catalog=JSON.parse(readFileSync(new URL('./scripts/store-search-catalog.json',import.meta.url),'utf8'))
      writeStoreBootstrapPages(directory,catalog)
    }
  }
}

function shopManualAssets() {
  let dir;
  let root;
  return {
    name:'elite-shop-manual-assets',apply:'build',enforce:'post',
    configResolved(config){ root=config.root; dir=resolve(config.root,config.build.outDir,'assets/shop-manual-v2'); },
    closeBundle(){
      for (const part of ['cmaps','standard_fonts','wasm','iccs']) {
        cpSync(resolve(root,'node_modules/pdfjs-dist',part),resolve(dir,'pdf',part),{recursive:true});
      }
      const ocr=resolve(dir,'ocr');
      mkdirSync(ocr,{recursive:true});
      for(const [from,to] of [
        ['tesseract.js/dist/worker.min.js','worker.min.js'],
        ['tesseract.js/dist/worker.min.js.LICENSE.txt','worker.min.js.LICENSE.txt'],
        ['tesseract.js-core/tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm.js'],
        ['tesseract.js-core/LICENSE','LICENSE-core.txt'],
        ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz','eng.traineddata.gz'],
        ['pdfjs-dist/LICENSE','../pdf/LICENSE'],
      ]) cpSync(resolve(root,'node_modules',from),resolve(ocr,to));
    }
  };
}

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  plugins: [
    base44({
      // Support for legacy code that imports the base44 SDK with @/integrations, @/entities, etc.
      // can be removed if the code has been updated to use the new SDK imports from @base44/sdk
      legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true',
      hmrNotifier: true,
      navigationNotifier: true,
      visualEditAgent: true
    }),
    react(),
    publicStoreBootstrap(),
    shopManualAssets(),
  ]
});