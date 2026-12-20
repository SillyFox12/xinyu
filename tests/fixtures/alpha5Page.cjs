// Run Next's server component in a fresh process rooted at the test installation.
// Only the component's serialized client props cross the restart boundary.
const {readFileSync} = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = require.extensions['.tsx'] = (mod, fileName) => {
  const {outputText} = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022, esModuleInterop: true
    }
  });
  mod._compile(outputText, fileName);
};

const Page = require('../../app/page.tsx').default;
Page().then(element => process.stdout.write(JSON.stringify(element.props)));
