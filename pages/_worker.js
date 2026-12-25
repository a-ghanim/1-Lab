// 1-lab.pages.dev, the public address. Everything is answered by the 1-lab-api Worker, so this never has to be
// deployed again when 1Lab changes. How it was put up: README.md, "The public address".
export default { fetch: (request, env) => env.API.fetch(request) };
