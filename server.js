if (!process.env.PORT) {
  process.env.PORT = '8033';
}

const { serverStart } = require('@fsiaonma/elpis');

serverStart({
  name: '职途 Careermap',
  homePage: '/view/careermap',
});
