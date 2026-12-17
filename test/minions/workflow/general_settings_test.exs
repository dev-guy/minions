defmodule Minions.Workflow.GeneralSettingsTest do
  use Minions.DataCase, async: false

  alias Minions.Workflow.GeneralSettings

  test "the logo animates by default and the choice saves" do
    assert GeneralSettings.current() == %{animate_logo: true}
    assert GeneralSettings.animate_logo?()

    assert {:ok, %{animate_logo: false}} = GeneralSettings.save(%{animate_logo: false})
    refute GeneralSettings.animate_logo?()

    assert {:ok, %{animate_logo: true}} = GeneralSettings.save(%{animate_logo: true})
    assert {:error, _} = GeneralSettings.save(%{animate_logo: nil})
  end
end
