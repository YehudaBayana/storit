import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen, userEvent } from "../../test-utils";
import { useToastStore } from "@/store/useToastStore";
import { ToastViewport } from "./ToastViewport";

afterEach(() => {
  useToastStore.setState({ toasts: [] });
});

describe("ToastViewport", () => {
  it("renders a toast action and invokes it when selected", async () => {
    const onUndo = jest.fn();
    useToastStore.getState().success("Item moved", { label: "Undo", onClick: onUndo });

    render(<ToastViewport />);

    expect(screen.getByText("Item moved")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Item moved")).toBeNull();
  });
});
