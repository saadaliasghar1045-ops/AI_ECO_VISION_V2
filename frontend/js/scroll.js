if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.classList.add("cinema");
    const lenis = window.Lenis ? new Lenis({ lerp: 0.085 }) : null;

    // element selector and the effect it gets while entering the screen
    const effects = [
        [".steps h2, .try h2, .features h2", "wipe"],
        [".steps li", "rise"],
        [".picks", "from-left"],
        [".result", "from-right"],
        [".features dl div:nth-child(odd)", "from-left"],
        [".features dl div:nth-child(even)", "from-right"],
        [".ticker", "from-right"],
        [".closing", "iris"],
        [".closing h2, .closing .button", "rise"],
        [".made", "wipe"],
        ["footer span", "rise"]
    ];
    const items = [];
    effects.forEach(([selector, effect]) => {
        document.querySelectorAll(selector).forEach((el) => {
            el.classList.add("fx", effect);
            items.push(el);
        });
    });

    const bar = document.createElement("div");
    bar.className = "progress";
    document.body.append(bar);

    const heroCopy = document.querySelector(".hero-copy");
    const field = document.getElementById("field");
    const story = document.querySelector(".together");
    const caption = document.querySelector(".caption");
    const scenes = ["Our planet", "One region", "Our country", "Our network"];

    // layout position, unaffected by the transforms applied below
    const pageTop = (el) => {
        let y = 0;
        for (; el; el = el.offsetParent) y += el.offsetTop;
        return y;
    };
    const clamp = (v) => Math.max(0, Math.min(1, v));

    function tick(time) {
        if (lenis) lenis.raf(time);
        const y = window.scrollY, h = window.innerHeight;
        const max = document.documentElement.scrollHeight - h;
        bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;

        items.forEach((el) => {
            const p = y >= max - 2 ? 1 : clamp((y + h - pageTop(el)) / (h * 0.45));
            el.style.setProperty("--p", (1 - Math.pow(1 - p, 3)).toFixed(3));
        });

        // hero: the camera pushes into the leaf while the headline leaves
        const gone = clamp(y / h);
        field.style.transform = `scale(${1 + gone * 0.35})`;
        heroCopy.style.transform = `translateY(${gone * -110}px)`;
        heroCopy.style.opacity = 1 - gone;

        const s = clamp((y - pageTop(story)) / (story.offsetHeight - h));
        const text = scenes[s < 0.25 ? 0 : s < 0.52 ? 1 : s < 0.68 ? 2 : 3];
        if (caption.textContent !== text) caption.textContent = text;
        // letterbox bars close in at the start and open at the end
        story.style.setProperty("--bars", clamp(Math.min(s * 8, (1 - s) * 8)));
        requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
}
