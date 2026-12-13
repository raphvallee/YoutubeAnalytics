import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { Card } from "../Card";
import { EmptyState } from "../EmptyState";
import { ListRow } from "../ListRow";
import { Pill } from "../Pill";
import { Skeleton } from "../Skeleton";
import { StatTile } from "../StatTile";
import { TAKEOUT_STEPS, TakeoutOnboarding } from "../TakeoutOnboarding";

describe("brand components", () => {
	it("Card renders title, subtitle, action and children", async () => {
		await render(
			<Card
				title="Favorite artists"
				subtitle="All time"
				action={<Text>Share</Text>}
			>
				<Text>row</Text>
			</Card>,
		);
		expect(screen.getByText("Favorite artists")).toBeTruthy();
		expect(screen.getByText("All time")).toBeTruthy();
		expect(screen.getByText("Share")).toBeTruthy();
		expect(screen.getByText("row")).toBeTruthy();
	});

	it("StatTile exposes one accessible label with the value", async () => {
		await render(
			<StatTile label="Music plays" value="39,744" hint="all time" />,
		);
		expect(screen.getByLabelText("Music plays: 39,744, all time")).toBeTruthy();
	});

	it("Pill reports selection and handles presses", async () => {
		const onPress = jest.fn();
		await render(<Pill label="7 days" selected onPress={onPress} />);
		const pill = screen.getByRole("button", { name: "7 days" });
		expect(pill.props.accessibilityState).toEqual({ selected: true });
		await fireEvent.press(pill);
		expect(onPress).toHaveBeenCalledTimes(1);
	});

	it("ListRow shows rank, value and is only pressable with onPress", async () => {
		const onPress = jest.fn();
		await render(
			<ListRow rank={1} title="Billie Eilish" value="1,284" share={1} />,
		);
		expect(screen.getByText("1")).toBeTruthy();
		expect(screen.getByText("1,284")).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
		await screen.rerender(<ListRow title="Billie Eilish" onPress={onPress} />);
		await fireEvent.press(screen.getByRole("button"));
		expect(onPress).toHaveBeenCalled();
	});

	it("Skeleton renders a loading placeholder", async () => {
		await render(<Skeleton height={20} />);
		expect(screen.getByTestId("skeleton")).toBeTruthy();
		expect(screen.getByLabelText("Loading")).toBeTruthy();
	});

	it("EmptyState renders title, message and actions", async () => {
		await render(
			<EmptyState
				title="No plays in this range"
				message="Your data ends Sep 5, 2026."
				actions={<Text>Reset</Text>}
			/>,
		);
		expect(screen.getByText("No plays in this range")).toBeTruthy();
		expect(screen.getByText("Your data ends Sep 5, 2026.")).toBeTruthy();
		expect(screen.getByText("Reset")).toBeTruthy();
	});

	it("TakeoutOnboarding lists the three README steps and wires buttons", async () => {
		const choose = jest.fn();
		await render(<TakeoutOnboarding onChooseFiles={choose} />);
		for (const step of TAKEOUT_STEPS)
			expect(screen.getByText(step)).toBeTruthy();
		await fireEvent.press(screen.getByRole("button", { name: "Choose files" }));
		expect(choose).toHaveBeenCalledTimes(1);
	});
});
