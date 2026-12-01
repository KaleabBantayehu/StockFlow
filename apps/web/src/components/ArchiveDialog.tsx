import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import type { ItemDto } from "@stockflow/contracts";
export function ArchiveDialog({
  item,
  pending,
  onCancel,
  onConfirm,
}: {
  item: ItemDto;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onClose={pending ? undefined : onCancel}>
      <DialogTitle>Archive &quot;{item.name}&quot;?</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary">
          This item will be removed from active inventory. Its stock and
          movement history will be preserved.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="error"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? "Archiving?" : "Archive Item"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
