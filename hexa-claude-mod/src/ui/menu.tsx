import { hexaOn, openPane, startPane, started } from '../session/session'
import { RUNNING } from '../account/settings'

// A row in the desktop app's right-click menu: open the pane, or turn it on where this account has it off.
export async function menuHook($: any, e: any) {
  const { Box, Button } = $.ui.resolve(e) as any
  const press = () => (RUNNING ? (started ? openPane($) : startPane($)) : hexaOn($))
  return (
    <Box key="hexa-menu" flexDirection="column">
      <Button key="hexa-open" onPress={press}>
        {RUNNING ? 'Open Hexa' : 'Turn Hexa on'}
      </Button>
    </Box>
  )
}
