<script lang="ts">
import { render, type KeymapInput, type LayoutInput } from "chavi-viz";
import "chavi-viz/base.css";
import "chavi-viz/theme.css";

import keymap from "../../../../test/fixtures/twin/twin.keymap.json";
import layout from "../../../../test/fixtures/twin/twin.layout.json";

const html = render(layout as LayoutInput, keymap as KeymapInput, {
  id: "vue-twin",
  headingLevel: 3,
});
</script>

<script setup lang="ts">
const board = html;
</script>

<template>
  <div v-html="board" />
</template>
