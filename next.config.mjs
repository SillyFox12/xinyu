export default {
  devIndicators: false,
  serverExternalPackages: ['anki-apkg-export'],
  ...(process.env.NETLIFY === 'true' && {
    env: {XINYU_HOSTED_PRACTICE: '1'},
    outputFileTracingIncludes: {
      '/*': ['./content/xinyu-classic/**/*', './examples/physics-department/**/*']
    }
  })
};
