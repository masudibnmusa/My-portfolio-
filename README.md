# 🌐 My Portfolio

Welcome to my personal portfolio website, where I showcase my projects, skills, and experience in software development and AI.

🔗 **Portfolio Website:**  
https://masudibnmusa.vercel.app/

## About Me

Software Engineering student at Daffodil International University, Bangladesh, passionate about building scalable software systems and intelligent applications. I specialize in backend development, system design, and creating real-world solutions using modern technologies.

## Contact

- LinkedIn: https://www.linkedin.com/in/masudibnmusa10
- GitHub: https://github.com/masudibnmusa
- Email: masudibnmusa10@gmail.com

## Development

Built with React + Vite, Tailwind CSS v4 and Motion. Content (projects, skills, links) lives in `src/data.js`.

```bash
npm install
npm run dev        # site only, at http://localhost:5173 (the AI chat won't reply here)
vercel dev         # site + /api/chat; needs GEMINI_API_KEY in the environment
npm run build      # production build into dist/
```

On Vercel: Framework Preset **Vite**, and set `GEMINI_API_KEY` in Environment Variables.

For a public deployment, add a [Vercel firewall rate limit](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) for `POST /api/chat` keyed by source IP. Start with 12 requests per minute per IP and set a Gemini quota appropriate for the project. The app also limits requests per function instance, which protects individual instances while the firewall and provider quota cover the deployment.
