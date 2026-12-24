import confetti from 'canvas-confetti'

const colors = ['#c39a45', '#ead3a0', '#b03a64', '#f3c9d3', '#6b2c66']

export function celebrate(rounds = 4) {
  for (let i = 0; i < rounds; i++) {
    setTimeout(() => {
      const shared = { colors, particleCount: 45, spread: 65, startVelocity: 48, disableForReducedMotion: true, zIndex: 100 }
      confetti({ ...shared, angle: 60, origin: { x: 0, y: 0.75 } })
      confetti({ ...shared, angle: 120, origin: { x: 1, y: 0.75 } })
    }, i * 550)
  }
}
