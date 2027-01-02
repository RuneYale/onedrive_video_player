/**
 * [INPUT]: depends on Text, View from nsh; depends on Button, Sheet, SheetContent, SheetHeader, SheetTitle from nsh-ui
 * [OUTPUT]: exports MobileActionSheet bottom action sheet backed by nsh-ui Sheet
 * [POS]: mobile action menu primitive in src/components/, replacing legacy ely/shadcn ActionSheet across MobileBrowserPage and MobileRecentPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View } from "nsh";
import {
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "nsh-ui";

export interface MobileActionSheetProps {
  open: boolean;
  title?: string;
  actions: readonly string[];
  cancel?: string;
  /** Optional 0-based index of the destructive action item. */
  destructive?: number;
  onSelect: (e: { index: number }) => void;
  onClose: () => void;
}

export function MobileActionSheet(props: MobileActionSheetProps) {
  return (
    <Sheet
      open={props.open}
      closeOnSwipe
      onOpenChange={(e) => {
        if (!e.open) props.onClose();
      }}
    >
      <SheetContent side="bottom" grabber closeButton={false}>
        <If when={props.title}>
          {(title) => (
            <SheetHeader>
              <SheetTitle>{title()}</SheetTitle>
            </SheetHeader>
          )}
        </If>
        <View style={{ gap: 8, paddingTop: 8 }}>
          <Each
            of={props.actions.map((label, index) => ({ label, index }))}
            key={(entry) => `${entry.index}-${entry.label}`}
          >
            {(entry) => (
              <Button
                variant={
                  props.destructive === entry().index
                    ? "destructive"
                    : "secondary"
                }
                size="lg"
                onPress={() => {
                  props.onSelect({ index: entry().index });
                  props.onClose();
                }}
                style={{ width: "100%" }}
              >
                <Text>{entry().label}</Text>
              </Button>
            )}
          </Each>
          <If when={props.cancel}>
            {(cancelLabel) => (
              <Button
                variant="outline"
                size="lg"
                onPress={props.onClose}
                style={{ width: "100%", marginTop: 4 }}
              >
                <Text>{cancelLabel()}</Text>
              </Button>
            )}
          </If>
        </View>
      </SheetContent>
    </Sheet>
  );
}
