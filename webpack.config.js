var bannerjs = require('bannerjs'),
    path = require('path'),
    webpack = require('webpack'),
    MinimizerPlugin = require('minimizer-webpack-plugin');

function isProduction(env) {
  if (!env) {
    return false;
  }
  // webpack 5 passes `{ production: true }` for `--env production`.
  // Older CLIs used `--env.production`, which arrived as a bare string/boolean.
  return env.production === true || env.production === 'true' || env === 'production';
}

module.exports = function(env) {
  var production = isProduction(env);

  var config = {
    mode: production ? 'production' : 'development',
    // Emit ES5 runtime so the UMD bundle stays compatible with older consumers.
    target: ['web', 'es5'],
    context: __dirname,
    entry: './src/main.js',
    resolve: {
      alias: {
        // Keep the Node `fs` loader out of the browser bundle.
        [path.resolve(__dirname, 'src/lib/load-scrapers.js')]: path.resolve(__dirname, 'src/lib/load-scrapers.webpack.js')
      }
    },
    devtool: false,
    performance: {
      hints: false
    },
    output: {
      filename: production ? 'genscrape.min.js' : 'genscrape.js',
      path: path.resolve(__dirname, 'dist'),
      library: 'genscrape',
      libraryTarget: 'umd',
      globalObject: 'this'
    },
    module: {
      rules: [
        {
          test: /\.js$/,
          exclude: /node_modules/,
          loader: 'babel-loader',
          options: {
            presets: [
              ['@babel/preset-env', {
                // Match the previous babel-preset-es2015 output: transpile to ES5
                // so the UMD bundle stays compatible with existing consumers.
                targets: { ie: '11' },
                bugfixes: true,
                modules: false
              }]
            ]
          }
        }
      ]
    },
    plugins: [
      new webpack.BannerPlugin({
        banner: bannerjs.onebanner(),
        raw: true
      })
    ]
  };

  if (production) {
    config.optimization = {
      minimize: true,
      minimizer: [
        new MinimizerPlugin({
          extractComments: false,
          minimizerOptions: {
            format: {
              comments: /^!/
            }
          }
        })
      ]
    };
  } else {
    config.optimization = {
      minimize: false
    };
  }

  return config;
};
