import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Action, Field, Icon, LinkedText, c, s } from "./ui";
import { normalizeUrl, splitLinks } from "../models/links";

export function DescriptionField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const normalized = normalizeUrl(url);
  const links = splitLinks(value).filter((part) => part.url);
  function addLink() {
    if (!normalized) return;
    const separator = !value || value.endsWith("\n") ? "" : value.endsWith(" ") ? "" : "\n";
    onChange(`${value}${separator}${normalized}`);
    setUrl("");
    setAdding(false);
  }
  return (
    <View style={{ gap: 12 }}>
      <Field
        label="Description (optional)"
        value={value}
        onChange={onChange}
        multiline
        maxLength={5000}
        placeholder="Add context, acceptance criteria or paste a link..."
        hint="Links starting with https:// or www. become tappable."
      />
      {links.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={s.label}>Links in this description</Text>
          {links.map((link, index) => (
            <View key={`${link.url}-${index}`} style={[s.row, { gap: 8 }]}>
              <Icon name="link-outline" size={16} color={c.blue} />
              <LinkedText text={link.text} style={[s.muted, { flex: 1 }]} />
            </View>
          ))}
        </View>
      )}
      {adding ? (
        <View style={[s.card, { padding: 16, gap: 12 }]}>
          <Field
            label="Link address"
            value={url}
            onChange={setUrl}
            keyboardType="url"
            placeholder="https://example.com/spec"
          />
          {!!url.trim() && !normalized && (
            <Text style={{ color: c.red, fontSize: 13 }}>
              Enter a web address such as https://example.com.
            </Text>
          )}
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Action
                secondary
                onPress={() => {
                  setAdding(false);
                  setUrl("");
                }}
              >
                Cancel
              </Action>
            </View>
            <View style={{ flex: 1 }}>
              <Action disabled={!normalized} onPress={addLink}>
                Add link
              </Action>
            </View>
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAdding(true)}
          style={({ pressed }) => [s.row, { minHeight: 44, gap: 8, alignSelf: "flex-start", opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon name="link-outline" size={18} color={c.green} />
          <Text style={[s.label, { color: c.green }]}>Add a link</Text>
        </Pressable>
      )}
    </View>
  );
}
