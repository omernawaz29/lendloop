// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ConfirmButton } from "./confirm-button";
import { PagedList } from "./paged-list";
import { RequestForm } from "./request-form";
import { ToolForm } from "./tool-form";

afterEach(cleanup);

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("ToolForm", () => {
  function setup(onSubmit = vi.fn().mockResolvedValue(null)) {
    const onDone = vi.fn();
    render(<ToolForm submitLabel="Save" onSubmit={onSubmit} onDone={onDone} />);
    return { onSubmit, onDone };
  }

  test("rejects blank text without calling the server", async () => {
    const { onSubmit } = setup();
    type("Name", "   ");
    type("Short description", "A drill");
    press("Save");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Enter a name and a description.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test("submits the details and closes", async () => {
    const { onSubmit, onDone } = setup();
    type("Name", "Drill");
    type("Short description", "Cordless");
    press("Save");

    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Drill",
      category: "power_tools",
      condition: "good",
      description: "Cordless",
    });
  });
});

describe("RequestForm", () => {
  test("shows a readable server error and stays open", async () => {
    const onDone = vi.fn();
    render(
      <RequestForm
        today="2027-03-10"
        onSubmit={() =>
          Promise.reject(new ConvexError({ code: "unavailable" }))
        }
        onDone={onDone}
      />,
    );
    press("Send request");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "The tool is already lent on some of those days.",
    );
    expect(onDone).not.toHaveBeenCalled();
  });

  test("moves the end date along with a later start", () => {
    render(
      <RequestForm today="2027-03-10" onSubmit={vi.fn()} onDone={vi.fn()} />,
    );
    type("From", "2027-03-20");
    expect((screen.getByLabelText("Until") as HTMLInputElement).value).toBe(
      "2027-03-20",
    );
  });
});

describe("ConfirmButton", () => {
  test("forgets an earlier failure when reopened", async () => {
    // jsdom does not implement the dialog methods.
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    render(
      <ConfirmButton
        label="Remove"
        question="Remove it?"
        onConfirm={() =>
          Promise.reject(new ConvexError({ code: "tool_on_loan" }))
        }
      />,
    );
    const hidden = { hidden: true };
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name, ...hidden }));

    click("Remove");
    click("Confirm");
    await screen.findByRole("alert", hidden);
    click("Keep as is");
    click("Remove");
    expect(screen.queryByRole("alert", hidden)).toBeNull();
  });
});

describe("PagedList", () => {
  const props = { empty: "Nothing here.", children: () => null };

  test("offers more when an empty page is not the last", () => {
    const loadMore = vi.fn();
    render(
      <PagedList
        {...props}
        items={[]}
        status="CanLoadMore"
        loadMore={loadMore}
      />,
    );
    expect(screen.queryByText("Nothing here.")).toBeNull();
    press("Load more");
    expect(loadMore).toHaveBeenCalled();
  });

  test("shows loading, then the empty state", () => {
    const { rerender } = render(<PagedList {...props} items={undefined} />);
    expect(screen.getByRole("status").textContent).toContain("Loading");
    rerender(<PagedList {...props} items={[]} />);
    expect(screen.getByText("Nothing here.")).toBeTruthy();
  });
});
