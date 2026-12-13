// Drizzle migration'ları `.sql` dosyalarını metin olarak içe aktarır (drizzle/migrations.js).
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
