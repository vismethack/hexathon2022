<script setup lang="ts">
import HexGlobeHero from './components/HexGlobeHero.vue';
import { credits, text as c } from './content';
</script>

<template>
  <header class="stage">
    <HexGlobeHero>
      <nav class="nav">
        <b>{{ c.site }}</b>
        <a v-for="l in c.links" :key="l.href" :href="l.href">{{ l.label }}</a>
      </nav>
    </HexGlobeHero>
  </header>
  <main class="about">
    <h2>{{ c.about.heading }}</h2>
    <dl>
      <div v-for="i in c.about.items" :key="i.name">
        <dt>{{ i.name }}</dt>
        <dd>{{ i.text }}</dd>
      </div>
    </dl>
    <p class="caution">{{ c.about.caution }}</p>
  </main>
  <footer class="credits">
    {{ credits.before }}<a :href="credits.ecmwf.href">{{ credits.ecmwf.label }}</a>{{ credits.middle }}<a :href="credits.licence.href">{{ credits.licence.label }}</a>{{ credits.after }}
  </footer>
</template>

<style scoped>
.stage {
  position: relative;
  height: max(680px, 100svh);
  background: var(--stage);
  /* Not "hidden": that would stop the time controls from staying at the bottom of the screen. */
  overflow: clip;
}
.nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 28px;
  padding: 18px var(--p) 0;
}
.nav b {
  font-family: var(--display);
  font-weight: 900;
  font-size: 22px;
  letter-spacing: -0.01em;
  margin-right: auto;
}
.nav a {
  padding: 8px 0;
}
.about {
  max-width: 1440px;
  margin: 0 auto;
  padding: 64px var(--p) 32px;
}
h2 {
  margin: 0;
  font-family: var(--display);
  font-weight: 900;
  font-size: clamp(32px, 3.4vw, 46px);
  letter-spacing: -0.02em;
  line-height: 1.02;
}
dl {
  margin: 32px 0 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
  gap: 0 48px;
}
dl > div {
  border-top: 1px solid var(--line);
  padding: 18px 0 26px;
}
dt {
  font-weight: 600;
  font-size: 19px;
}
dd {
  margin: 4px 0 0;
  color: var(--soft);
  max-width: 62ch;
}
.caution {
  margin: 0;
  font-weight: 600;
}
.credits {
  max-width: 1440px;
  margin: 0 auto;
  padding: 0 var(--p) 48px;
  font-size: 16px;
  color: var(--soft);
}
@media (max-width: 1200px) {
  .stage {
    height: auto;
  }
}
@media (max-width: 700px) {
  .nav {
    column-gap: 18px;
  }
  .nav b {
    font-size: 19px;
  }
  .nav a {
    font-size: 15px;
  }
  .about {
    padding-top: 40px;
  }
}
</style>
