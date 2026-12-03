import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, userEvent } from "../../test-utils";
import { toastDurationMs, useToastStore } from "@/store/useToastStore";
import { ToastViewport } from "./ToastViewport";

afterEach(() => {
  jest.useRealTimers();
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

  it("pauses an undo toast on hover and focus without resetting its remaining time", () => {
    jest.useFakeTimers();
    const onPauseChange = jest.fn();
    useToastStore.getState().success("Item moved", {
      label: "Undo",
      onClick: jest.fn(),
      onPauseChange,
    });

    render(<ToastViewport />);

    const toast = screen.getByRole("alert");
    act(() => jest.advanceTimersByTime(6_000));
    fireEvent.mouseEnter(toast);
    act(() => jest.advanceTimersByTime(20_000));
    expect(screen.getByText("Item moved")).toBeTruthy();

    fireEvent.mouseLeave(toast);
    fireEvent.focus(toast);
    act(() => jest.advanceTimersByTime(20_000));
    expect(screen.getByText("Item moved")).toBeTruthy();

    fireEvent.blur(toast);
    act(() => jest.advanceTimersByTime(toastDurationMs - 6_000 - 1));
    expect(screen.getByText("Item moved")).toBeTruthy();
    act(() => jest.advanceTimersByTime(1));
    expect(screen.queryByText("Item moved")).toBeNull();
    expect(onPauseChange).toHaveBeenNthCalledWith(1, true);
    expect(onPauseChange).toHaveBeenNthCalledWith(2, false, 20_000);
    expect(onPauseChange).toHaveBeenNthCalledWith(3, true);
    expect(onPauseChange).toHaveBeenNthCalledWith(4, false, 20_000);
  });
});
